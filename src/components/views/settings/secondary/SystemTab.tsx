import React from 'react';
import { Navigation, Play, Square } from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  TIRE_COUNTRY_RULES,
} from '../../../../data/settingsCatalog';
import type {
  CurrencyCode,
  LanguageCode,
  LauncherSettings,
  TireCountryCode,
  TouchSoundStyle,
} from '../../../../types/launcher';
import type {
  LauncherStatusSnapshot,
  NativeOperationResult,
} from '../../../../types/nativeBridge';
import { t } from '../../../../utils/i18n';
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
  demoTripActive?: boolean;
  onToggleDemoTrip?: () => void;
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
  demoTripActive = false,
  onToggleDemoTrip,
}) => {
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

            {/* Демо-поездка */}
            <div className="space-y-2.5 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#222222] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <Navigation className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('Демо-поездка (без OBD-адаптера)')}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Симулирует движение по маршруту (или городу), скорость, RPM и TPMS без подключённого адаптера')}
                    </div>
                  </div>
                </div>
                {onToggleDemoTrip && (
                  <button
                    type="button"
                    onClick={onToggleDemoTrip}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 car-transition ${
                      demoTripActive
                        ? ''
                        : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90'
                    }`}
                    style={
                      demoTripActive
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {demoTripActive ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{demoTripActive ? t('Остановить') : t('Запустить')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Главный экран при включении */}
            <div className="space-y-2.5 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('При включении')}</div>
              <button
                type="button"
                onClick={() => onRequestDefaultLauncher()}
                className="w-full min-h-[56px] px-5 py-4 rounded-xl bg-zinc-50 dark:bg-[#222222] flex items-center justify-between gap-3 text-left cursor-pointer"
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
