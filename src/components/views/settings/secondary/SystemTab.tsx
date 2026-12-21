import React from 'react';
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  TIRE_COUNTRY_RULES,
} from '../../../../data/settingsCatalog';
import type {
  CurrencyCode,
  LanguageCode,
  LauncherSettings,
  ResolutionPreset,
  TireCountryCode,
  TouchSoundStyle,
} from '../../../../types/launcher';
import type {
  LauncherStatusSnapshot,
  NativeOperationResult,
} from '../../../../types/nativeBridge';
import { t } from '../../../../utils/i18n';
import {
  RESOLUTION_PRESETS,
  type ResolutionPresetMeta,
  type ScreenFormFactor,
} from '../../../../utils/screenLayout';
import { useScreenFormFactor } from '../../../../hooks/useScreenFormFactor';
import { CustomSelect } from '../../../CustomSelect';
import { SegmentedSwitch } from '../../../SegmentedSwitch';
import { playUiClickSound } from '../../../../utils/soundAlert';
import { ToggleCard } from './ToggleCard';

export interface SystemTabProps {
  settings: LauncherSettings;
  maint: LauncherSettings['maintenanceSettings'];
  sys: LauncherSettings['systemSettings'];
  launcherStatus: LauncherStatusSnapshot | null;
  isNativeAndroid: boolean;
  platformVendorBadge: string;
  onRequestDefaultLauncher: () => NativeOperationResult;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const SystemTab: React.FC<SystemTabProps> = ({
  settings,
  maint,
  sys,
  launcherStatus,
  isNativeAndroid,
  platformVendorBadge,
  onRequestDefaultLauncher,
  onUpdateSettings,
}) => {
  const { formFactor: detectedFormFactor } = useScreenFormFactor(
    settings.launcherLayout.resolutionPreset,
  );

  const formFactorLabel = (ff: ScreenFormFactor) => {
    switch (ff) {
      case 'ultrawide':
        return t('Ультраширокий');
      case 'portrait':
        return t('Вертикальный');
      default:
        return t('Стандартный');
    }
  };

  const selectResolution = (resolutionPreset: ResolutionPreset) => {
    onUpdateSettings((p) => ({
      ...p,
      launcherLayout: { ...p.launcherLayout, resolutionPreset },
    }));
  };

  const presetGroups: { id: ScreenFormFactor; title: string; items: ResolutionPresetMeta[] }[] = [
    {
      id: 'standard',
      title: t('Стандартные'),
      items: RESOLUTION_PRESETS.filter((p) => p.formFactor === 'standard'),
    },
    {
      id: 'ultrawide',
      title: t('Ультраширокие'),
      items: RESOLUTION_PRESETS.filter((p) => p.formFactor === 'ultrawide'),
    },
    {
      id: 'portrait',
      title: t('Вертикальные (Tesla)'),
      items: RESOLUTION_PRESETS.filter((p) => p.formFactor === 'portrait'),
    },
  ];
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Основное')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Регион, язык, масштаб интерфейса и главный экран')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Страна, валюта и язык */}
            <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-country-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Страна')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<TireCountryCode>
                    id="sys-country-select"
                    value={maint.tireCountry}
                    ariaLabel={t('Страна')}
                    minMenuWidth={270}
                    options={TIRE_COUNTRY_RULES.map((rule) => ({
                      value: rule.code,
                      label: t(rule.name),
                      meta: rule.defaultCurrency,
                    }))}
                    onChange={(tireCountry) => {
                      const matchedRule = TIRE_COUNTRY_RULES.find((r) => r.code === tireCountry);
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          tireCountry,
                          ...(matchedRule ? { currency: matchedRule.defaultCurrency } : {}),
                        },
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-currency-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Валюта расчётов')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<CurrencyCode>
                    id="sys-currency-select"
                    value={maint.currency}
                    ariaLabel={t('Валюта расчётов')}
                    minMenuWidth={250}
                    options={CURRENCY_OPTIONS.map((c) => ({
                      value: c.code,
                      prefix: t(c.symbol),
                      label: t(c.name),
                      meta: c.code,
                    }))}
                    onChange={(currency) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        maintenanceSettings: {
                          ...p.maintenanceSettings,
                          currency,
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="sys-language-select"
                  className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {t('Язык')}
                </label>
                <div className="min-w-[210px] sm:min-w-[240px]">
                  <CustomSelect<LanguageCode>
                    id="sys-language-select"
                    value={sys.language}
                    ariaLabel={t('Язык')}
                    minMenuWidth={250}
                    options={LANGUAGE_OPTIONS.map((opt) => {
                      const supported =
                        opt.code === 'auto' || opt.code === 'ru' || opt.code === 'en' || opt.code === 'kk';
                      return {
                        value: opt.code,
                        label: opt.code === 'auto' ? t(opt.label) : opt.label,
                        meta: supported ? undefined : t('Скоро'),
                        disabled: !supported,
                      };
                    })}
                    onChange={(language) =>
                      onUpdateSettings((p) => ({
                        ...p,
                        systemSettings: { ...p.systemSettings, language },
                      }))
                    }
                  />
                </div>
              </div>

              <div data-no-global-click-sound="true">
                <ToggleCard
                  grouped
                  label={t('Звук нажатия кнопок')}
                  hint={t('Короткий отклик при нажатии на кнопки и переключатели')}
                  checked={sys.touchSoundsEnabled !== false}
                  onChange={(v) => {
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, touchSoundsEnabled: v },
                    }));
                    if (v) playUiClickSound(sys.touchSoundStyle ?? 'ios', true);
                  }}
                />

                {sys.touchSoundsEnabled !== false && (
                  <div className="py-3.5 px-1 border-t border-zinc-200/80 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('Вариант звука')}
                    </div>
                    <SegmentedSwitch<TouchSoundStyle>
                      value={sys.touchSoundStyle ?? 'ios'}
                      options={[
                        { value: 'ios', label: 'iOS' },
                        { value: 'soft', label: t('Мягкий') },
                        { value: 'click', label: t('Механика') },
                        { value: 'glass', label: t('Стекло') },
                        { value: 'wood', label: t('Дерево') },
                      ]}
                      onChange={(touchSoundStyle) => {
                        onUpdateSettings((p) => ({
                          ...p,
                          systemSettings: { ...p.systemSettings, touchSoundStyle },
                        }));
                        playUiClickSound(touchSoundStyle, true);
                      }}
                      size="sm"
                      ariaLabel={t('Вариант звука')}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Масштаб и формат экрана ГУ */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {t('Профиль разрешения (масштаб сетки)')}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('Сетка подстраивается под соотношение сторон экрана автоматически')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => selectResolution('auto')}
                  aria-pressed={settings.launcherLayout.resolutionPreset === 'auto'}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer car-transition ${
                    settings.launcherLayout.resolutionPreset === 'auto'
                      ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-contrast)]'
                      : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  <span>{t('Авто (100%)')}</span>
                  {settings.launcherLayout.resolutionPreset === 'auto' && (
                    <span className="text-[10px] font-medium opacity-85">
                      · {formFactorLabel(detectedFormFactor)}
                    </span>
                  )}
                </button>
              </div>

              <div className="space-y-2.5" role="group" aria-label={t('Профиль разрешения')}>
                {presetGroups.map((group) => (
                  <div key={group.id} className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {group.title}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {group.items.map((preset) => {
                        const active = settings.launcherLayout.resolutionPreset === preset.id;
                        const maxSide = 28;
                        const ratio = preset.width / preset.height;
                        const previewW = ratio >= 1 ? maxSide : Math.max(11, Math.round(maxSide * ratio));
                        const previewH = ratio >= 1 ? Math.max(10, Math.round(maxSide / ratio)) : maxSide;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => selectResolution(preset.id)}
                            aria-pressed={active}
                            className={`min-h-[50px] px-3 py-2 rounded-xl border flex items-center gap-2.5 text-left cursor-pointer car-transition ${
                              active
                                ? 'border-[var(--accent-color)] bg-[color-mix(in_srgb,var(--accent-color)_12%,transparent)] text-zinc-900 dark:text-white'
                                : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742] text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-8 h-8 shrink-0 flex items-center justify-center"
                            >
                              <span
                                className={`block rounded-[3px] border-[1.5px] ${
                                  active
                                    ? 'border-[var(--accent-color)] bg-[color-mix(in_srgb,var(--accent-color)_22%,transparent)]'
                                    : 'border-zinc-400 dark:border-zinc-500 bg-zinc-200/50 dark:bg-zinc-600/30'
                                }`}
                                style={{ width: `${previewW}px`, height: `${previewH}px` }}
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block font-mono-tabular text-xs font-semibold leading-tight truncate">
                                {preset.label}
                              </span>
                              {preset.tag && (
                                <span className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 leading-tight mt-0.5">
                                  {preset.tag}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Главный экран при включении */}
            <div className="space-y-2.5 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('При включении')}</div>
              <button
                type="button"
                onClick={() => onRequestDefaultLauncher()}
                className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div>
                  <div className="text-sm font-medium">{t('Лаунчер по умолчанию (HOME)')}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {launcherStatus?.isDefaultLauncher
                      ? t('MoonDrive сейчас назначен главным экраном устройства')
                      : launcherStatus?.currentHomeLabel
                        ? t('Текущий главный экран: {}', launcherStatus.currentHomeLabel)
                        : t('Тот, что появляется при включении и при нажатии «Домой»')}
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    launcherStatus?.isDefaultLauncher
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {isNativeAndroid
                    ? launcherStatus?.isDefaultLauncher
                      ? t('Активен')
                      : t('Назначить')
                    : t('Только Android APK')}
                </span>
              </button>
            </div>
        </div>
      </div>
    );
};
