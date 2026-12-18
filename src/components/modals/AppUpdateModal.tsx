import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { UseGitHubUpdateResult } from '../../hooks/useGitHubUpdate';
import {
  evaluateReleaseTrust,
  formatBytesRu,
  formatReleaseDateRu,
  parseReleaseNotesLines,
} from '../../utils/githubUpdater';
import { t, useLang } from '../../utils/i18n';

interface AppUpdateModalProps {
  open: boolean;
  updater: UseGitHubUpdateResult;
  isNativeAndroid: boolean;
  onClose: () => void;
  onOpenAboutSettings?: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  open,
  updater,
  isNativeAndroid,
  onClose,
  onOpenAboutSettings,
}) => {
  const lang = useLang();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const release = updater.latestRelease;
  if (!open || !release) return null;

  const trust = evaluateReleaseTrust(release);
  const notesLines = parseReleaseNotesLines(release.body, {
    lang,
    stripInstallFooter: isNativeAndroid,
  });
  const nativeState = updater.nativeUpdateState;
  const nativeStatus = nativeState?.status ?? 'idle';
  const isDownloading = nativeStatus === 'downloading' || nativeStatus === 'verifying';
  const isReady = nativeStatus === 'ready' && nativeState?.hasReadyApk;
  const needsPermission = nativeStatus === 'needs_permission';
  const nativeProgress = Math.max(0, Math.min(100, nativeState?.progress ?? 0));

  return (
    <div
      className="absolute inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
    >
      <div
        className="w-full max-w-lg max-h-full flex flex-col md-card p-4 sm:p-5 shadow-2xl text-zinc-900 dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="app-update-modal-title"
                className="font-display text-base sm:text-lg font-semibold truncate"
              >
                {t('Доступно обновление MoonDrive')}
              </h2>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="font-mono-tabular">
                  v{updater.currentVersion} → v{release.version}
                </span>
                {release.publishedAt && (
                  <>
                    <span>·</span>
                    <span>{formatReleaseDateRu(release.publishedAt)}</span>
                  </>
                )}
                {release.apkAsset && release.apkAsset.size > 0 && (
                  <>
                    <span>·</span>
                    <span className="font-mono-tabular">
                      {formatBytesRu(release.apkAsset.size)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть')}
            className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-4 space-y-3 overflow-y-auto car-scroll pr-0.5">
          {/* Trust / Security Badges */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {trust.sha256Hex && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                SHA-256
              </span>
            )}
            {nativeState?.signatureMatch === true && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('Подпись проверена')}
              </span>
            )}
            {trust.pinStatus === 'mismatch' && (
              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                {t('SHA-256 не совпадает')}
              </span>
            )}
          </div>

          {/* Release notes */}
          {notesLines.length > 0 && (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 max-h-48 overflow-y-auto car-scroll">
              <ul className="space-y-1 text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 list-disc pl-4">
                {notesLines.map((line, idx) => (
                  <li key={idx} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Native Download Progress */}
          {(isDownloading || needsPermission || nativeStatus === 'error') && (
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 space-y-2">
              {isDownloading && (
                <>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="inline-flex items-center gap-1.5 text-zinc-800 dark:text-zinc-100">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                      {nativeStatus === 'verifying'
                        ? t('Проверка SHA-256 и подписи APK…')
                        : t('Загрузка обновления… {}%', nativeProgress)}
                    </span>
                    {nativeState && (nativeState.downloadedBytes ?? 0) > 0 && (
                      <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                        {formatBytesRu(nativeState.downloadedBytes ?? 0)}
                        {nativeState.totalBytes && nativeState.totalBytes > 0
                          ? ` / ${formatBytesRu(nativeState.totalBytes)}`
                          : ''}
                      </span>
                    )}
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${nativeStatus === 'verifying' ? 100 : nativeProgress}%` }}
                    />
                  </div>
                </>
              )}

              {needsPermission && (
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
            <div className="text-xs text-zinc-600 dark:text-zinc-300 px-1">
              {updater.nativeUpdateActionMsg}
            </div>
          )}
        </div>

        {/* Footer Actions (large 44px+ driving-safe touch targets) */}
        <div className="mt-4 pt-3 border-t border-zinc-200 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                updater.skipVersion(release.version);
                onClose();
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              {t('Пропустить версию')}
            </button>
            {onOpenAboutSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAboutSettings();
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {t('Подробнее')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
            >
              {t('Позже')}
            </button>

            {release.apkAsset && trust.downloadAllowed && updater.canNativeSelfUpdate ? (
              isDownloading ? (
                <button
                  type="button"
                  onClick={updater.cancelNativeDownload}
                  className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Отменить')}
                </button>
              ) : needsPermission ? (
                <button
                  type="button"
                  onClick={updater.openInstallPermission}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Разрешить установку')}
                </button>
              ) : isReady ? (
                <button
                  type="button"
                  onClick={updater.installReadyApk}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {t('Установить сейчас')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void updater.startNativeUpdate()}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {t('Обновить сейчас')}
                </button>
              )
            ) : release.apkAsset && trust.downloadAllowed ? (
              <a
                href={release.apkAsset.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                {t('Скачать APK')}
              </a>
            ) : (
              <a
                href={release.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                {t('Страница релиза')}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
