import React from 'react';
import {
  BatteryCharging,
  Bluetooth,
  Copy,
  Download,
  FileText,
  RotateCcw,
  Share2,
  Upload,
} from 'lucide-react';
import type { LauncherSettings } from '../../../../types/launcher';
import type {
  AnrTelemetrySnapshot,
  DeviceFeaturesSnapshot,
  HeadUnitPlatformSnapshot,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../../../../types/nativeBridge';
import {
  isValidHttpsTelemetryUrl,
  resolveHeadUnitVendorLabel,
  type AppErrorLogEntry,
  type UnifiedHeadUnitBundleResult,
} from '../../../../utils/errorLog';
import { getAppLocale, t } from '../../../../utils/i18n';
import { SegmentedSwitch } from '../../../SegmentedSwitch';
import { ToggleTrack } from '../../../ToggleSwitch';
import type { MergedLogItem } from './types';

export interface AboutApkTabProps {
  platformVendorBadge: string;
  settings: LauncherSettings;
  capabilities: SystemCapabilities;
  deviceFeatures: DeviceFeaturesSnapshot | null;
  systemEvents: SystemEventLogEntry[];
  anrTelemetry?: AnrTelemetrySnapshot | null;
  permissionsState: NativePermissionsSnapshot | null;
  permissionFeedback?: string | null;
  isNativeAndroid: boolean;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  apkNotice: string | null;
  setApkNotice: React.Dispatch<React.SetStateAction<string | null>>;
  diagNotice: string | null;
  huDiagNotice: string | null;
  anrEndpointInput: string;
  setAnrEndpointInput: React.Dispatch<React.SetStateAction<string>>;
  anrNotice: string | null;
  anrUploading: boolean;
  sysLogFilter: 'all' | 'issues' | 'app' | 'android';
  setSysLogFilter: React.Dispatch<React.SetStateAction<'all' | 'issues' | 'app' | 'android'>>;
  apkSubTab: 'permissions' | 'diagnostics';
  setApkSubTab: React.Dispatch<React.SetStateAction<'permissions' | 'diagnostics'>>;
  confirmAction: string | null;
  setConfirmAction: (key: string | null) => void;
  appLogs: AppErrorLogEntry[];
  unifiedBundlePreview: UnifiedHeadUnitBundleResult | null;
  totalIssueCount: number;
  mergedLogs: MergedLogItem[];
  handleExportUnifiedHuBundle: (format: 'txt' | 'json') => void;
  handleShareUnifiedHuBundle: (format?: 'txt' | 'json') => Promise<void>;
  handleDownloadDiagnosticLog: () => void;
  handleCopyDiagnosticLog: () => Promise<void>;
  handleShareDiagnosticLog: () => Promise<void>;
  handleClearAllLogs: () => void;
  handleExportAnr: (format: 'json' | 'txt') => void;
  handleShareAnr: (format: 'json' | 'txt') => Promise<void>;
  handleSaveAnrEndpoint: () => void;
  handleUploadAnrNow: () => Promise<void>;
  handleClearAnr: () => void;
  onRefreshSystemDiagnostics: () => void;
  onRecheckPermissions: () => NativePermissionsSnapshot | null;
  onRequestPermission: (key: NativePermissionKey | string) => NativePermissionRequestResult;
  onRequestAllRuntimePermissions: () => NativePermissionRequestResult;
  onOpenPermissionSettings: (key: NativePermissionKey | string) => boolean;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const AboutApkTab: React.FC<AboutApkTabProps> = ({
  platformVendorBadge,
  settings,
  capabilities,
  deviceFeatures,
  systemEvents,
  anrTelemetry,
  permissionsState,
  permissionFeedback,
  isNativeAndroid,
  headUnitPlatform,
  apkNotice,
  setApkNotice,
  diagNotice,
  huDiagNotice,
  anrEndpointInput,
  setAnrEndpointInput,
  anrNotice,
  anrUploading,
  sysLogFilter,
  setSysLogFilter,
  apkSubTab,
  setApkSubTab,
  confirmAction,
  setConfirmAction,
  appLogs,
  unifiedBundlePreview,
  totalIssueCount,
  mergedLogs,
  handleExportUnifiedHuBundle,
  handleShareUnifiedHuBundle,
  handleDownloadDiagnosticLog,
  handleCopyDiagnosticLog,
  handleShareDiagnosticLog,
  handleClearAllLogs,
  handleExportAnr,
  handleShareAnr,
  handleSaveAnrEndpoint,
  handleUploadAnrNow,
  handleClearAnr,
  onRefreshSystemDiagnostics,
  onRecheckPermissions,
  onRequestPermission,
  onRequestAllRuntimePermissions,
  onOpenPermissionSettings,
  onUpdateSettings,
}) => {
  const permSummary = permissionsState?.summary;
  const drivingPerms = (permissionsState?.permissions ?? []).filter((p) => p.group !== 'system');
  const systemPerms = (permissionsState?.permissions ?? []).filter((p) => p.group === 'system');

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Система и обновления')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Разрешения Android и диагностика головного устройства')}
          </p>
        </div>

        <SegmentedSwitch<'permissions' | 'diagnostics'>
          value={apkSubTab}
          options={[
            {
              value: 'permissions',
              label: permSummary && permSummary.granted < permSummary.total
                ? t('Права Android ({}/{})', permSummary.granted, permSummary.total)
                : t('Права Android'),
            },
            { value: 'diagnostics', label: t('Диагностика') },
          ]}
          onChange={setApkSubTab}
          fullWidth
          size="md"
          ariaLabel={t('Разделы о программе')}
        />
      </div>

      {apkSubTab === 'permissions' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Разрешения Android')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isNativeAndroid && permSummary
                    ? t('Выдано {} из {} · повторная проверка при возврате из настроек', permSummary.granted, permSummary.total)
                    : t('Управление доступом к GPS, Bluetooth, звонкам и системным функциям')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRecheckPermissions()}
                  className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Проверить')}
                </button>
                <button
                  type="button"
                  onClick={() => onRequestAllRuntimePermissions()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  {t('Выдать все основные')}
                </button>
              </div>
            </div>

            {permissionFeedback && (
              <div className="text-xs rounded-xl px-3 py-2 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                {permissionFeedback}
              </div>
            )}

            {isNativeAndroid && permissionsState?.permissions ? (
              <div className="space-y-4">
                {drivingPerms.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      {t('Для вождения и связи')}
                    </div>
                    <div className="space-y-2">
                      {drivingPerms.map((perm) => {
                        const statusBadge = perm.granted
                          ? t('Разрешено')
                          : perm.permanentlyDenied
                            ? t('Отключено в ОС')
                            : perm.kind === 'special'
                              ? t('Нужны настройки')
                              : t('Не выдано');
                        return (
                          <div
                            key={perm.key}
                            className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {perm.label}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    perm.granted
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : perm.permanentlyDenied
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {statusBadge}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {perm.description}
                              </div>
                            </div>

                            {!perm.granted && (
                              <button
                                type="button"
                                onClick={() =>
                                  perm.requiresSystemSettings
                                    ? onOpenPermissionSettings(
                                        perm.permanentlyDenied ? 'app_settings' : perm.key,
                                      )
                                    : onRequestPermission(perm.key)
                                }
                                className="min-h-[40px] px-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold shrink-0 cursor-pointer"
                              >
                                {perm.requiresSystemSettings ? t('Открыть настройки') : t('Запросить')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {systemPerms.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-700/70">
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      {t('Системные права ОС')}
                    </div>
                    <div className="space-y-2">
                      {systemPerms.map((perm) => {
                        const statusBadge = perm.granted
                          ? t('Разрешено')
                          : perm.permanentlyDenied
                            ? t('Отключено в ОС')
                            : perm.kind === 'special'
                              ? t('Нужны настройки')
                              : t('Не выдано');
                        return (
                          <div
                            key={perm.key}
                            className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {perm.label}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    perm.granted
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : perm.permanentlyDenied
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {statusBadge}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {perm.description}
                              </div>
                            </div>

                            {!perm.granted && (
                              <button
                                type="button"
                                onClick={() =>
                                  perm.requiresSystemSettings
                                    ? onOpenPermissionSettings(
                                        perm.permanentlyDenied ? 'app_settings' : perm.key,
                                      )
                                    : onRequestPermission(perm.key)
                                }
                                className="min-h-[40px] px-3.5 rounded-lg bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold shrink-0 cursor-pointer"
                              >
                                {perm.requiresSystemSettings ? t('Открыть настройки') : t('Запросить')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold">{t('Системная яркость экрана')}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {isNativeAndroid
                        ? capabilities.canWriteSettings || capabilities.canSetBrightness
                          ? t('Разрешение выдано — яркость экрана управляется на уровне системы')
                          : t('Разрешение не выдано — сейчас используется программное затемнение')
                        : t('Доступно только внутри собранного Android APK')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPermissionSettings('write_settings')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                  >
                    {capabilities.canWriteSettings || capabilities.canSetBrightness
                      ? t('Разрешено')
                      : t('Открыть настройки')}
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BatteryCharging className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">{t('Фоновая работа без ограничений')}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {isNativeAndroid
                          ? capabilities.batteryOptimizationIgnored
                            ? t('Экономия заряда отключена — OBD и фоновые службы работают стабильно')
                            : t('Отключите экономию заряда, чтобы OBD и музыка не засыпали')
                          : t('Доступно только внутри собранного Android APK')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPermissionSettings('battery_optimization')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer"
                  >
                    {capabilities.batteryOptimizationIgnored ? t('Разрешено') : t('Разрешить')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {apkSubTab === 'diagnostics' && (
        <div className="space-y-4">
          {/* Совместимость ГУ (FYT / Teyes / TS10 / Topway) и единый экспорт */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('Совместимость ГУ (FYT / Teyes / TS10 / Topway)')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono-tabular">
                  {resolveHeadUnitVendorLabel(headUnitPlatform)}
                  {headUnitPlatform?.platformChip ? ` · ${headUnitPlatform.platformChip}` : ''}
                  {' · '}
                  {t(
                    'ANR: {} · Мост: {} · Ошибок: {}',
                    unifiedBundlePreview?.anrStallsCount ??
                      anrTelemetry?.persistedCount ??
                      anrTelemetry?.totalStalls ??
                      0,
                    unifiedBundlePreview?.systemEventsCount ?? systemEvents.length,
                    unifiedBundlePreview?.issueCount ?? totalIssueCount,
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshSystemDiagnostics()}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('Обновить')}
              </button>
            </div>

            {unifiedBundlePreview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {unifiedBundlePreview.compatChecks.map((chk) => (
                  <div
                    key={chk.key}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {chk.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {chk.detail}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        chk.status === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : chk.status === 'warn'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {chk.status === 'ok'
                        ? t('Готово')
                        : chk.status === 'warn'
                          ? t('Проверить')
                          : t('Инфо')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleExportUnifiedHuBundle('txt')}
                className="min-h-[42px] px-3.5 rounded-xl bg-[var(--accent-color)] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Экспорт лога ГУ (1 клик)')}
              </button>
              <button
                type="button"
                onClick={() => handleExportUnifiedHuBundle('json')}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {t('JSON (.json)')}
              </button>
              <button
                type="button"
                onClick={() => void handleShareUnifiedHuBundle('txt')}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('Отправить')}
              </button>
            </div>

            {huDiagNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {huDiagNotice}
              </div>
            )}
          </div>

          {/* Диагностика функций устройства */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Диагностика функций устройства')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {deviceFeatures
                    ? `${deviceFeatures.manufacturer} ${deviceFeatures.model} · Android ${deviceFeatures.androidRelease} (SDK ${deviceFeatures.sdkInt})`
                    : t('Аппаратные и системные возможности проверяются через Android Core')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRefreshSystemDiagnostics()}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('Обновить')}
              </button>
            </div>

            {deviceFeatures ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  {
                    label: t('Платформа ГУ и MCU'),
                    ok: true,
                    detail: headUnitPlatform?.platformChip
                      ? `${platformVendorBadge} · ${headUnitPlatform.platformChip}`
                      : platformVendorBadge,
                  },
                  {
                    label: t('Wi-Fi / прямое вкл.'),
                    ok: deviceFeatures.wifiHardware,
                    detail: deviceFeatures.wifiDirectToggle ? t('Прямое API') : t('Через панель ОС'),
                  },
                  {
                    label: 'Bluetooth / BLE',
                    ok: deviceFeatures.bluetoothHardware,
                    detail: deviceFeatures.bleHardware ? 'Classic + BLE' : t('Без BLE'),
                  },
                  {
                    label: t('GPS-модуль'),
                    ok: deviceFeatures.gpsHardware,
                    detail:
                      deviceFeatures.gpsProviders.length > 0
                        ? deviceFeatures.gpsProviders.join(', ')
                        : t('Провайдеры не найдены'),
                  },
                  {
                    label: t('Датчик освещённости (LUX)'),
                    ok: deviceFeatures.lightSensor,
                    detail: deviceFeatures.lightSensor ? t('Доступен') : t('Отсутствует на плате'),
                  },
                  {
                    label: 'USB Host (OTG)',
                    ok: deviceFeatures.usbHostOtg,
                    detail: deviceFeatures.usbHostOtg ? 'ELM327 USB / CAN' : t('Нет USB Host'),
                  },
                  {
                    label: t('Системная громкость'),
                    ok: !deviceFeatures.audioVolumeFixed,
                    detail: deviceFeatures.audioVolumeFixed
                      ? t('Фиксированная (MCU)')
                      : 'AudioManager STREAM_MUSIC',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{item.label}</div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        item.ok
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {item.ok ? t('Есть') : t('Нет')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {isNativeAndroid
                  ? t('Нажмите «Обновить» для опроса модулей устройства')
                  : t('Веб-режим: аппаратная проверка Android недоступна')}
              </div>
            )}
          </div>

          {/* Единый журнал ошибок и системных событий */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">
                  {t('Чтение ошибок и системный лог ({})', appLogs.length + systemEvents.length)}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('JS/React: {} · Android Core: {} · Ошибок: {}', appLogs.length, systemEvents.length, totalIssueCount)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadDiagnosticLog}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('Скачать (.txt)')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareDiagnosticLog()}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {t('Отправить')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnosticLog()}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {t('Копировать')}
                </button>
                {confirmAction === 'clear-all-logs' &&
                (appLogs.length > 0 || systemEvents.length > 0) ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmAction(null);
                        handleClearAllLogs();
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Подтвердить')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('clear-all-logs')}
                    disabled={appLogs.length === 0 && systemEvents.length === 0}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                  >
                    {t('Очистить')}
                  </button>
                )}
              </div>
            </div>

            <SegmentedSwitch<'all' | 'issues' | 'app' | 'android'>
              value={sysLogFilter}
              options={[
                { value: 'all', label: t('Все ({})', appLogs.length + systemEvents.length) },
                { value: 'issues', label: t('Ошибки ({})', totalIssueCount) },
                { value: 'app', label: `JS / React (${appLogs.length})` },
                { value: 'android', label: `Android (${systemEvents.length})` },
              ]}
              onChange={setSysLogFilter}
              size="sm"
              ariaLabel={t('Фильтр журнала ошибок')}
            />

            {diagNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {diagNotice}
              </div>
            )}

            {(() => {
              const visibleEvents = mergedLogs.filter((item) => {
                if (sysLogFilter === 'issues') return item.badgeTone !== 'ok';
                if (sysLogFilter === 'app') return item.origin === 'app';
                if (sysLogFilter === 'android') return item.origin === 'android';
                return true;
              });

              if (visibleEvents.length === 0) {
                return (
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {sysLogFilter === 'issues'
                      ? t('Ошибок и сбоев пока не зафиксировано.')
                      : t('Журнал пока пуст.')}
                  </div>
                );
              }

              return (
                <div className="space-y-1.5 max-h-72 overflow-y-auto car-scroll">
                  {visibleEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-1 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold ${
                                ev.badgeTone === 'ok'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : ev.badgeTone === 'warn'
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {ev.badge}
                            </span>
                            <span className="font-mono-tabular text-[10px] text-zinc-400 break-all">
                              {ev.meta}
                              {ev.count && ev.count > 1 ? ` · ×${ev.count}` : ''}
                            </span>
                          </div>
                          <div className="text-zinc-800 dark:text-zinc-200 break-words">
                            {ev.message}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      {ev.stack && (
                        <pre className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#333742] rounded-lg p-2 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                          {ev.stack}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Телеметрия ANRWatchdog */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{t('Телеметрия ANRWatchdog')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {anrTelemetry
                    ? t(
                        'Порог: {} мс · Зависаний в сессии: {} · Макс.: {} мс · Сохранено: {}',
                        anrTelemetry.thresholdMs,
                        anrTelemetry.totalStalls,
                        anrTelemetry.maxStallMs,
                        anrTelemetry.persistedCount,
                      )
                    : isNativeAndroid
                      ? t('Watchdog отслеживает зависания UI-потока и сохраняет stack trace на диск')
                      : t('Веб-режим: нативный ANRWatchdog работает в Android APK (доступен экспорт событий)')}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  anrTelemetry?.active
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {anrTelemetry?.active ? t('Активен') : isNativeAndroid ? t('Пауза') : t('Веб-режим')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportAnr('json')}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Скачать ANR (.json)')}
              </button>
              <button
                type="button"
                onClick={() => handleExportAnr('txt')}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {t('Скачать ANR (.txt)')}
              </button>
              <button
                type="button"
                onClick={() => void handleShareAnr('json')}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('Отправить файл')}
              </button>
              {confirmAction === 'clear-anr-reports' && (anrTelemetry?.persistedCount ?? 0) > 0 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmAction(null);
                      handleClearAnr();
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('Подтвердить')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                  >
                    {t('Отмена')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('clear-anr-reports')}
                  disabled={(anrTelemetry?.persistedCount ?? 0) === 0}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                >
                  {t('Очистить ANR')}
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
              <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                {t('Свой HTTPS endpoint для отправки отчётов ANR')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={anrEndpointInput}
                  onChange={(e) => setAnrEndpointInput(e.target.value)}
                  onBlur={handleSaveAnrEndpoint}
                  placeholder="https://telemetry.example.com/api/anr"
                  className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleSaveAnrEndpoint}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-medium cursor-pointer"
                >
                  {t('Сохранить')}
                </button>
                <button
                  type="button"
                  disabled={anrUploading || !anrEndpointInput.trim()}
                  onClick={() => void handleUploadAnrNow()}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {anrUploading ? t('Отправка…') : t('Отправить на endpoint')}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Автоотправка при обнаружении нового зависания (если задан HTTPS endpoint)')}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.systemSettings.anrAutoUpload)}
                  disabled={!isValidHttpsTelemetryUrl(anrEndpointInput)}
                  onClick={() =>
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: {
                        ...p.systemSettings,
                        anrAutoUpload: !p.systemSettings.anrAutoUpload,
                      },
                    }))
                  }
                  className="disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <ToggleTrack checked={Boolean(settings.systemSettings.anrAutoUpload)} />
                </button>
              </div>

              {anrTelemetry?.lastUploadMessage && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t('Последняя отправка: {}', anrTelemetry.lastUploadMessage)}
                </div>
              )}
            </div>

            {anrNotice && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 break-all">
                {anrNotice}
              </div>
            )}

            {anrTelemetry && anrTelemetry.reports.length > 0 && (
              <div className="space-y-1.5 max-h-56 overflow-y-auto car-scroll">
                {anrTelemetry.reports.slice(0, 10).map((rep) => (
                  <div
                    key={rep.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-semibold text-rose-600 dark:text-rose-400">
                        {t('Зависание {} мс', rep.stallMs)}
                        {rep.topFrame ? ` · ${rep.topFrame}` : ''}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-zinc-400 shrink-0">
                        {new Date(rep.timestamp).toLocaleString(getAppLocale())}
                      </span>
                    </div>
                    {rep.stack && (
                      <pre className="text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#333742] rounded-lg p-2 max-h-24 overflow-auto whitespace-pre-wrap break-all">
                        {rep.stack}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {apkNotice && (
        <div className="text-xs rounded-xl px-3 py-2 bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
          {apkNotice}
        </div>
      )}
    </div>
  );
};
