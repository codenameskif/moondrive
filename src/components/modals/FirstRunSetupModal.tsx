import React, { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Home,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  HeadUnitPlatformSnapshot,
  LauncherStatusSnapshot,
  NativeOperationResult,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
} from '../../types/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { SegmentedSwitch } from '../SegmentedSwitch';
import type { DevicePairingTab } from './DevicePairingModal';

export { FIRST_RUN_SETUP_STORAGE_KEY, shouldAutoOpenFirstRunWizard } from './firstRunSetup';

const DRIVING_PERMISSION_KEYS = ['location', 'bluetooth', 'phone', 'notifications'] as const;
const SPECIAL_PERMISSION_KEYS = [
  'write_settings',
  'notification_listener',
  'battery_optimization',
  'install_packages',
] as const;

interface FirstRunSetupModalProps {
  open: boolean;
  onClose: () => void;
  onFinish: () => void;
  isNativeAndroid: boolean;
  permissionsState: NativePermissionsSnapshot | null;
  permissionFeedback?: string | null;
  launcherStatus: LauncherStatusSnapshot | null;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  onRequestPermissionsForKeys: (keys: string[]) => NativePermissionRequestResult;
  onRequestPermission: (key: NativePermissionKey | string) => NativePermissionRequestResult;
  onOpenPermissionSettings: (key: NativePermissionKey | string) => boolean;
  onRecheckPermissions: () => NativePermissionsSnapshot | null;
  onRequestDefaultLauncher: () => NativeOperationResult;
  onOpenDevicePairing: (tab?: DevicePairingTab) => void;
}

export const FirstRunSetupModal: React.FC<FirstRunSetupModalProps> = ({
  open,
  onClose,
  onFinish,
  isNativeAndroid,
  permissionsState,
  permissionFeedback,
  launcherStatus,
  headUnitPlatform,
  onRequestPermissionsForKeys,
  onRequestPermission,
  onOpenPermissionSettings,
  onRecheckPermissions,
  onRequestDefaultLauncher,
  onOpenDevicePairing,
}) => {
  useLang();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [homeActionMsg, setHomeActionMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setHomeActionMsg(null);
    if (isNativeAndroid) {
      onRecheckPermissions();
    }
  }, [open, isNativeAndroid, onRecheckPermissions]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const drivingItems = useMemo(() => {
    const list = permissionsState?.permissions ?? [];
    const fallbackMeta: Record<(typeof DRIVING_PERMISSION_KEYS)[number], { label: string; desc: string }> = {
      location: { label: t('Геолокация (GPS)'), desc: t('Скорость, погода и подсказки дорог') },
      bluetooth: { label: 'Bluetooth / BLE', desc: t('Поиск, сопряжение OBD-II, TPMS и аудио') },
      phone: { label: t('Телефон и звонки'), desc: t('Номеронабиратель, вызовы и контакты') },
      notifications: { label: t('Уведомления'), desc: t('Статус фоновых служб и обновлений') },
    };
    return DRIVING_PERMISSION_KEYS.map((key) => {
      const found = list.find((p) => p.key === key);
      return {
        key,
        label: found?.label || fallbackMeta[key].label,
        description: found?.description || fallbackMeta[key].desc,
        granted: Boolean(found?.granted),
        permanentlyDenied: Boolean(found?.permanentlyDenied),
      };
    });
  }, [permissionsState]);

  const specialItems = useMemo(() => {
    const list = permissionsState?.permissions ?? [];
    const fallbackMeta: Record<(typeof SPECIAL_PERMISSION_KEYS)[number], { label: string; desc: string }> = {
      write_settings: { label: t('Системная яркость'), desc: t('Автояркость экрана по времени и фарам') },
      notification_listener: { label: t('Доступ к уведомлениям'), desc: t('Перехват треков, обложек и кнопок медиа') },
      battery_optimization: { label: t('Работа без ограничений'), desc: t('Стабильный фоновый OBD-II и TPMS без сна') },
      install_packages: { label: t('Установка обновлений'), desc: t('Самообновление APK с GitHub') },
    };
    return SPECIAL_PERMISSION_KEYS.map((key) => {
      const found = list.find((p) => p.key === key);
      return {
        key,
        label: found?.label || fallbackMeta[key].label,
        description: found?.description || fallbackMeta[key].desc,
        granted: Boolean(found?.granted),
      };
    });
  }, [permissionsState]);

  if (!open) return null;

  const platformLabel = headUnitPlatform
    ? headUnitPlatform.platformVendor === 'fyt' || headUnitPlatform.fytMcuDetected
      ? 'FYT MCU'
      : headUnitPlatform.platformVendor === 'topway' || headUnitPlatform.topwayBtDetected
        ? 'Topway'
        : headUnitPlatform.platformVendor === 'mtc' || headUnitPlatform.mtcDetected
          ? 'MTC / HCT'
          : 'Android'
    : 'Android';

  const drivingGrantedCount = drivingItems.filter((i) => i.granted).length;
  const specialGrantedCount = specialItems.filter((i) => i.granted).length;

  return (
    <div
      className="absolute inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Мастер настройки MoonDrive')}
        className="w-full max-w-2xl max-h-full md-card-lg shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 space-y-3 shrink-0 bg-zinc-50/75 dark:bg-[#333742]/45 border-b border-zinc-200/80 dark:border-zinc-700/80">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
              >
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                  {t('Быстрая настройка MoonDrive')}
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {t('Шаг {} из 3 · безопасная настройка на стоянке', step)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрыть')}
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#333742] hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <SegmentedSwitch<1 | 2 | 3>
            value={step}
            options={[
              { value: 1, label: t('1. Права ({}/{})', drivingGrantedCount, drivingItems.length) },
              { value: 2, label: t('2. Система ({}/{})', specialGrantedCount, specialItems.length) },
              { value: 3, label: t('3. ГУ и авто') },
            ]}
            onChange={setStep}
            fullWidth
            size="md"
            ariaLabel={t('Шаги мастера настройки')}
          />
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto car-scroll p-4 sm:p-5 space-y-4">
          {permissionFeedback && (
            <div className="px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300">
              {permissionFeedback}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('Основные разрешения для вождения')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('Выдайте доступ к GPS, Bluetooth, звонкам и уведомлениям одним запросом')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRequestPermissionsForKeys([...DRIVING_PERMISSION_KEYS])}
                    className="min-h-[48px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('Выдать все разрешения сразу')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRecheckPermissions()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    {t('Проверить')}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-zinc-50/70 dark:bg-[#333742]/45">
                {drivingItems.map((item) => (
                  <div
                    key={item.key}
                    className="min-h-[60px] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {item.label}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.description}
                      </div>
                    </div>
                    {item.granted ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{t('Разрешено')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          item.permanentlyDenied
                            ? onOpenPermissionSettings('app_settings')
                            : onRequestPermission(item.key)
                        }
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        {item.permanentlyDenied ? t('Открыть настройки') : t('Разрешить')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('Особые настройки Android')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t('Включаются в системных экранах Android для яркости, музыки, фона и OTA-обновлений')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRecheckPermissions()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {t('Проверить статус')}
                </button>
              </div>

              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80 border border-zinc-200 dark:border-zinc-700 rounded-2xl overflow-hidden bg-zinc-50/70 dark:bg-[#333742]/45">
                {specialItems.map((item) => (
                  <div
                    key={item.key}
                    className="min-h-[60px] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {item.label}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {item.description}
                      </div>
                    </div>
                    {item.granted ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{t('Разрешено')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenPermissionSettings(item.key)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>{t('Открыть настройки')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex items-start gap-3">
                  <Cpu className="w-5 h-5 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {t('Платформа магнитолы и автозапуск (HOME)')}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular mt-0.5">
                      {platformLabel}
                      {headUnitPlatform?.platformChip ? ` · ${headUnitPlatform.platformChip}` : ''}
                      {' · '}
                      {launcherStatus?.isDefaultLauncher ? t('HOME активен') : t('HOME не назначен')}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const res = onRequestDefaultLauncher();
                      setHomeActionMsg(res.message || res.reason || null);
                    }}
                    className="min-h-[48px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Home className="w-4 h-4" />
                    <span>
                      {launcherStatus?.isDefaultLauncher
                        ? t('Проверить лаунчер (HOME)')
                        : t('Назначить главным (HOME)')}
                    </span>
                  </button>
                </div>

                {homeActionMsg && (
                  <div className="text-xs text-zinc-600 dark:text-zinc-300">{homeActionMsg}</div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex items-start gap-3">
                  <Bluetooth className="w-5 h-5 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {t('Bluetooth, OBD-II и датчики TPMS')}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {t('Подключите сканер ELM327 и датчики давления в шинах прямо из встроенного мастера')}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onFinish();
                    onOpenDevicePairing('bluetooth');
                  }}
                  className="min-h-[48px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Bluetooth className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>{t('Открыть мастер BT / OBD / TPMS')}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 shrink-0 bg-zinc-50/75 dark:bg-[#333742]/45 border-t border-zinc-200/80 dark:border-zinc-700/80 flex items-center justify-between gap-3">
          {step === 1 ? (
            <button
              type="button"
              onClick={onFinish}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {t('Пропустить')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t('Назад')}</span>
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev === 1 ? 2 : 3))}
              className="min-h-[44px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>{t('Далее')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinish}
              className="min-h-[44px] px-5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('Готово')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
