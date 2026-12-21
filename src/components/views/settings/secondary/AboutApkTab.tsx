import React from 'react';
import {
  AlertCircle,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Upload,
} from 'lucide-react';
import type { LauncherSettings } from '../../../../types/launcher';
import type {
  AnrTelemetrySnapshot,
  DeviceFeaturesSnapshot,
  HeadUnitPlatformSnapshot,
  LauncherStatusSnapshot,
  NativeOperationResult,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../../../../types/nativeBridge';
import {
  copyDiagnosticText,
  isValidHttpsTelemetryUrl,
  resolveHeadUnitVendorLabel,
  type AppErrorLogEntry,
  type UnifiedHeadUnitBundleResult,
} from '../../../../utils/errorLog';
import { getAppLocale, t, type SupportedLang } from '../../../../utils/i18n';
import { getNativeBridge } from '../../../../utils/nativeBridge';
import { SegmentedSwitch } from '../../../SegmentedSwitch';
import { ToggleTrack } from '../../../ToggleSwitch';
import type { UseGitHubUpdateResult } from '../../../../hooks/useGitHubUpdate';
import {
  GITHUB_OWNER,
  GITHUB_RELEASES_PAGE_URL,
  GITHUB_REPO,
  evaluateReleaseTrust,
  formatBytesRu,
  formatCheckedTimeRu,
  formatReleaseDateRu,
  parseReleaseNotesLines,
} from '../../../../utils/githubUpdater';
import type { MergedLogItem } from './types';

export interface AboutApkTabProps {
  lang: SupportedLang;
  platformVendorBadge: string;
  settings: LauncherSettings;
  capabilities: SystemCapabilities;
  deviceFeatures: DeviceFeaturesSnapshot | null;
  launcherStatus: LauncherStatusSnapshot | null;
  systemEvents: SystemEventLogEntry[];
  anrTelemetry?: AnrTelemetrySnapshot | null;
  permissionsState: NativePermissionsSnapshot | null;
  permissionFeedback?: string | null;
  isNativeAndroid: boolean;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  updater: UseGitHubUpdateResult;
  notesExpanded: boolean;
  setNotesExpanded: React.Dispatch<React.SetStateAction<boolean>>;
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
  apkSubTab: 'overview' | 'permissions' | 'diagnostics';
  setApkSubTab: React.Dispatch<React.SetStateAction<'overview' | 'permissions' | 'diagnostics'>>;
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
  onRequestDefaultLauncher: () => NativeOperationResult;
  onRecheckPermissions: () => NativePermissionsSnapshot | null;
  onRequestPermission: (key: NativePermissionKey | string) => NativePermissionRequestResult;
  onRequestAllRuntimePermissions: () => NativePermissionRequestResult;
  onOpenPermissionSettings: (key: NativePermissionKey | string) => boolean;
  onOpenFirstRunWizard?: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export const AboutApkTab: React.FC<AboutApkTabProps> = ({
  lang,
  platformVendorBadge,
  settings,
  capabilities,
  deviceFeatures,
  launcherStatus,
  systemEvents,
  anrTelemetry,
  permissionsState,
  permissionFeedback,
  isNativeAndroid,
  headUnitPlatform,
  updater,
  notesExpanded,
  setNotesExpanded,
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
  onRequestDefaultLauncher,
  onRecheckPermissions,
  onRequestPermission,
  onRequestAllRuntimePermissions,
  onOpenPermissionSettings,
  onOpenFirstRunWizard,
  onUpdateSettings,
}) => {
  const permSummary = permissionsState?.summary;
  const permPercent = permSummary && permSummary.total > 0
    ? Math.round((permSummary.granted / permSummary.total) * 100)
    : 0;
  const drivingPerms = (permissionsState?.permissions ?? []).filter((p) => p.group !== 'system');
  const systemPerms = (permissionsState?.permissions ?? []).filter((p) => p.group === 'system');

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('О программе')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Сведения о версии, обновления и системные настройки головного устройства')}
          </p>
        </div>

        {/* Head Unit Readiness Summary Card */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Cpu className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {deviceFeatures
                    ? `${deviceFeatures.manufacturer} ${deviceFeatures.model} · Android ${deviceFeatures.androidRelease}`
                    : t('Головное устройство')}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono-tabular">
                  {platformVendorBadge}
                  {headUnitPlatform?.platformChip ? ` · ${headUnitPlatform.platformChip}` : ''}
                  {isNativeAndroid && (
                    <>
                      {' · '}
                      <span
                        className={
                          launcherStatus?.isDefaultLauncher
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {launcherStatus?.isDefaultLauncher ? t('HOME активен') : t('HOME не назначен')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isNativeAndroid && permSummary && (
            <div className="space-y-1.5 pt-1 border-t border-zinc-200/70 dark:border-zinc-700/70">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                  {t('Готовность разрешений: {} из {}', permSummary.granted, permSummary.total)}
                </span>
                {permSummary.granted < permSummary.total && apkSubTab !== 'permissions' ? (
                  <button
                    type="button"
                    onClick={() => setApkSubTab('permissions')}
                    className="font-semibold text-[var(--accent-color)] hover:underline cursor-pointer"
                  >
                    {t('Настроить права')}
                  </button>
                ) : (
                  <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                    {permPercent}%
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    permSummary.granted >= permSummary.total
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${permPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <SegmentedSwitch<'overview' | 'permissions' | 'diagnostics'>
          value={apkSubTab}
          options={[
            { value: 'overview', label: t('Статус и обновления') },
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

      {apkSubTab === 'overview' && (
        <div className="space-y-4">
          {(() => {
            const release = updater.latestRelease;
            const notesLines = release
              ? parseReleaseNotesLines(release.body, {
                  lang,
                  stripInstallFooter: isNativeAndroid,
                })
              : [];
            const visibleNotes = notesExpanded ? notesLines : notesLines.slice(0, 4);
            const trust = evaluateReleaseTrust(release);
            const shortDigest = trust.sha256Hex;
            const nativeState = updater.nativeUpdateState;
            const nativeStatus = nativeState?.status ?? 'idle';
            const isDownloading =
              nativeStatus === 'downloading' || nativeStatus === 'verifying';
            const isReadyApk =
              nativeStatus === 'ready' && Boolean(nativeState?.hasReadyApk);
            const needsInstallPerm = nativeStatus === 'needs_permission';
            const nativeProgress = Math.max(0, Math.min(100, nativeState?.progress ?? 0));
            const sourceLabel =
              release?.source === 'release-manifest' || release?.source === 'github-raw'
                ? 'update.json'
                : release?.source === 'jsdelivr'
                  ? 'jsDelivr CDN'
                  : 'GitHub API';

            return (
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{t('Обновление с GitHub')}</span>
                      {updater.status === 'update-available' && release && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          {t('Доступна v{}', release.version)}
                        </span>
                      )}
                      {updater.isVersionSkipped && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                          {t('Пропущена')}
                        </span>
                      )}
                      {updater.status === 'up-to-date' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('Актуально')}
                        </span>
                      )}
                      {updater.status === 'checking' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                          {t('Проверка…')}
                        </span>
                      )}
                      {updater.status === 'error' && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {t('Ошибка')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {GITHUB_OWNER}/{GITHUB_REPO}
                      {release && (
                        <>
                          {' · '}
                          {sourceLabel}
                        </>
                      )}
                      {updater.checkedAt && (
                        <>
                          {' · '}
                          {t('Проверено: {}', formatCheckedTimeRu(updater.checkedAt))}
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={updater.isChecking}
                    onClick={() => void updater.checkForUpdates(true)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${updater.isChecking ? 'animate-spin' : ''}`} />
                    {updater.isChecking ? t('Проверка…') : t('Проверить')}
                  </button>
                </div>

                {updater.error && (
                  <div className="rounded-xl px-3 py-2.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                    <span>{updater.error}</span>
                    <a
                      href={GITHUB_RELEASES_PAGE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline underline-offset-2 inline-flex items-center gap-1 shrink-0"
                    >
                      {t('Релизы GitHub')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {release && (
                  <div
                    className={`p-3 rounded-xl border space-y-2.5 ${
                      updater.hasUpdate
                        ? 'bg-emerald-500/[0.08] border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'bg-white dark:bg-[#22252D] border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {updater.hasUpdate ? t('Новая версия: {}', release.name) : t('Последний релиз: {}', release.name)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono-tabular text-zinc-600 dark:text-zinc-300">
                          {release.tagName}
                        </span>
                        {release.prerelease && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">
                            Pre-release
                          </span>
                        )}
                        {trust.tagStatus === 'verified' ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            {t('Тег подписан')}
                          </span>
                        ) : trust.tagStatus === 'unsigned' || trust.tagStatus === 'unverified' ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" />
                            {t('Тег не подписан')}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-[10px] font-medium">
                            {t('Подпись тега не проверена')}
                          </span>
                        )}
                        {nativeState?.signatureMatch === true && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {t('Подпись APK OK')}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatReleaseDateRu(release.publishedAt)}
                      </span>
                    </div>

                    {release.apkAsset && (
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono-tabular">
                          APK: {release.apkAsset.name} ({formatBytesRu(release.apkAsset.size)})
                        </span>
                        {shortDigest ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              title={`SHA-256: ${shortDigest}`}
                              className={`font-mono-tabular ${
                                trust.pinStatus === 'matched'
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : trust.pinStatus === 'mismatch'
                                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                    : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              SHA-256: {shortDigest.slice(0, 8)}…{shortDigest.slice(-8)}
                              {trust.pinStatus === 'matched' ? ' · Pin OK' : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                void copyDiagnosticText(shortDigest).then(() => {
                                  setApkNotice(t('SHA-256 скопирован в буфер обмена'));
                                });
                              }}
                              title={t('Скопировать SHA-256')}
                              aria-label={t('Скопировать SHA-256')}
                              className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">
                            {t('SHA-256 не указан')}
                          </span>
                        )}
                      </div>
                    )}

                    {trust.pinStatus === 'mismatch' && (
                      <div className="rounded-xl px-3 py-2 bg-rose-500/15 border border-rose-500/35 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>
                          {t('SHA-256 релиза не совпадает с ожидаемым отпечатком — прямая загрузка APK заблокирована.')}
                        </span>
                      </div>
                    )}

                    {visibleNotes.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        <ul className="space-y-0.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-4">
                          {visibleNotes.map((line, idx) => (
                            <li key={idx} className="break-words">
                              {line}
                            </li>
                          ))}
                        </ul>
                        {notesLines.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setNotesExpanded((prev) => !prev)}
                            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            {notesExpanded
                              ? t('Свернуть описание')
                              : t('Показать ещё ({})', notesLines.length - 4)}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Native OTA Download Progress / Permission / Errors */}
                    {updater.canNativeSelfUpdate &&
                      (isDownloading || needsInstallPerm || nativeStatus === 'error') && (
                        <div className="rounded-xl p-2.5 bg-zinc-100/80 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 space-y-1.5">
                          {isDownloading && (
                            <>
                              <div className="flex items-center justify-between gap-2 text-xs font-medium">
                                <span className="inline-flex items-center gap-1.5">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                                  {nativeStatus === 'verifying'
                                    ? t('Проверка SHA-256 и подписи APK…')
                                    : t('Загрузка обновления… {}%', nativeProgress)}
                                </span>
                                {nativeState && (nativeState.downloadedBytes ?? 0) > 0 && (
                                  <span className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {formatBytesRu(nativeState.downloadedBytes ?? 0)}
                                    {nativeState.totalBytes && nativeState.totalBytes > 0
                                      ? ` / ${formatBytesRu(nativeState.totalBytes)}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                                  style={{
                                    width: `${nativeStatus === 'verifying' ? 100 : nativeProgress}%`,
                                  }}
                                />
                              </div>
                            </>
                          )}
                          {needsInstallPerm && (
                            <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              <span>
                                {t('APK скачан и проверен. Разрешите установку пакетов для MoonDrive в настройках Android.')}
                              </span>
                            </div>
                          )}
                          {nativeStatus === 'error' && nativeState?.error && (
                            <div className="text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>{nativeState.error}</span>
                            </div>
                          )}
                        </div>
                      )}

                    {updater.nativeUpdateActionMsg && !isDownloading && (
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                        {updater.nativeUpdateActionMsg}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {release.apkAsset && trust.downloadAllowed && updater.canNativeSelfUpdate ? (
                        isDownloading ? (
                          <button
                            type="button"
                            onClick={updater.cancelNativeDownload}
                            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {t('Отменить')}
                          </button>
                        ) : needsInstallPerm ? (
                          <button
                            type="button"
                            onClick={updater.openInstallPermission}
                            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {t('Разрешить установку')}
                          </button>
                        ) : isReadyApk ? (
                          <button
                            type="button"
                            onClick={updater.installReadyApk}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {t('Установить сейчас')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void updater.startNativeUpdate()}
                            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              updater.hasUpdate
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updater.hasUpdate
                              ? t('Скачать и установить APK')
                              : t('Переустановить APK')}
                            {release.apkAsset.size > 0
                              ? ` (${formatBytesRu(release.apkAsset.size)})`
                              : ''}
                          </button>
                        )
                      ) : (
                        release.apkAsset &&
                        trust.downloadAllowed && (
                          <a
                            href={release.apkAsset.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                              updater.hasUpdate
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {updater.hasUpdate ? t('Скачать обновление APK') : t('Скачать APK')}
                            {release.apkAsset.size > 0
                              ? ` (${formatBytesRu(release.apkAsset.size)})`
                              : ''}
                          </a>
                        )
                      )}

                      {updater.hasUpdate && (
                        updater.isVersionSkipped ? (
                          <button
                            type="button"
                            onClick={updater.clearSkippedVersion}
                            className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            {t('Сбросить пропуск')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updater.skipVersion(release.version)}
                            className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            {t('Пропустить версию')}
                          </button>
                        )
                      )}

                      <a
                        href={release.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {t('Страница релиза')}
                      </a>

                      {!isNativeAndroid && (
                        <button
                          type="button"
                          onClick={() => window.location.reload()}
                          className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t('Перезагрузить веб')}
                        </button>
                      )}
                    </div>

                    {updater.hasUpdate && isNativeAndroid && !updater.canNativeSelfUpdate && (
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('После загрузки откройте скачанный APK в шторке уведомлений или «Загрузках» Android для установки поверх текущей сборки.')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{t('Главный экран Android (HOME Launcher)')}</span>
                  {isNativeAndroid && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                        launcherStatus?.isDefaultLauncher
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {launcherStatus?.isDefaultLauncher ? t('MoonDrive по умолчанию') : t('Не назначен')}
                    </span>
                  )}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isNativeAndroid
                    ? launcherStatus?.isDefaultLauncher
                      ? t('Кнопка «Домой» и автозапуск оболочки закреплены за MoonDrive')
                      : t('Текущий лаунчер: {}', launcherStatus?.currentHomeLabel || launcherStatus?.currentHomePackage || t('не определён'))
                    : t('Назначение системным HOME-лаунчером доступно только внутри Android APK')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = onRequestDefaultLauncher();
                  setApkNotice(res.message || res.reason || t('Статус: {}', res.status));
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 text-xs font-semibold cursor-pointer shrink-0"
              >
                {launcherStatus?.isDefaultLauncher ? t('Проверить / сменить') : t('Назначить главным')}
              </button>
            </div>
          </div>

          {onOpenFirstRunWizard && (
            <button
              type="button"
              onClick={onOpenFirstRunWizard}
              className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium">{t('Мастер настройки (3 шага)')}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Повторно пройти настройку разрешений, автозапуска HOME и устройств авто')}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const bridge = getNativeBridge();
              if (bridge?.openSystemSettings) {
                bridge.openSystemSettings('main');
              } else {
                setApkNotice(t('Доступно только внутри собранного Android APK'));
              }
            }}
            className="w-full min-h-[56px] p-3.5 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-sm font-medium">{t('Системные настройки Android')}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {t('Быстрый переход в Wi-Fi, Bluetooth и параметры головного устройства.')}
              </div>
            </div>
            <Sliders className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      )}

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
