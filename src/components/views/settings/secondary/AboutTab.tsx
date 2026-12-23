import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { LauncherSettings } from '../../../../types/launcher';
import type {
  DeviceFeaturesSnapshot,
  HeadUnitPlatformSnapshot,
  LauncherStatusSnapshot,
  NativePermissionsSnapshot,
} from '../../../../types/nativeBridge';
import type { UseGitHubUpdateResult } from '../../../../hooks/useGitHubUpdate';
import {
  APP_VERSION,
  GITHUB_RELEASES_PAGE_URL,
  evaluateReleaseTrust,
  formatBytesRu,
  parseReleaseNotesLines,
} from '../../../../utils/githubUpdater';
import { copyDiagnosticText } from '../../../../utils/errorLog';
import { t, type SupportedLang } from '../../../../utils/i18n';
import { getNativeBridge } from '../../../../utils/nativeBridge';
import { ToggleTrack } from '../../../ToggleSwitch';

export interface AboutTabProps {
  lang: SupportedLang;
  platformVendorBadge: string;
  settings: LauncherSettings;
  deviceFeatures: DeviceFeaturesSnapshot | null;
  launcherStatus: LauncherStatusSnapshot | null;
  headUnitPlatform?: HeadUnitPlatformSnapshot | null;
  permissionsState?: NativePermissionsSnapshot | null;
  isNativeAndroid: boolean;
  totalIssueCount: number;
  updater: UseGitHubUpdateResult;
  onOpenCrashLogs: () => void;
  onOpenSystemPermissions: () => void;
  onOpenFirstRunWizard?: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

const MoonDriveAppIcon: React.FC = () => (
  <svg
    viewBox="0 0 108 108"
    className="w-12 h-12 rounded-xl shrink-0 shadow-sm"
    aria-hidden="true"
  >
    <path
      fill="#0B0B0D"
      d="M18,0h72a18,18 0,0 1,18 18v72a18,18 0,0 1,-18 18h-72a18,18 0,0 1,-18 -18v-72a18,18 0,0 1,18 -18z"
    />
    <path
      fill="#D71921"
      d="M54,24a30,30 0,1 0,24 48a22,22 0,1 1,-24 -48z"
    />
    <path
      fill="#F4F4F6"
      d="M62,36a8,8 0,1 0,0 16a8,8 0,1 0,0 -16z"
    />
  </svg>
);

function formatLastChecked(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface LicenseItem {
  name: string;
  license: string;
  url: string;
  note: () => string;
}

interface LicenseGroup {
  title: () => string;
  items: LicenseItem[];
}

const LICENSE_GROUPS: LicenseGroup[] = [
  {
    title: () => t('Карты и геоданные'),
    items: [
      {
        name: 'OpenStreetMap & Overpass API',
        license: 'ODbL 1.0',
        url: 'https://www.openstreetmap.org/copyright',
        note: () => t('Картографические данные, камеры, знаки и лимиты скорости'),
      },
      {
        name: 'OpenFreeMap',
        license: 'OpenMapTiles / ODbL',
        url: 'https://openfreemap.org/',
        note: () => t('Векторные тайлы и шрифты'),
      },
      {
        name: 'MapLibre GL JS',
        license: 'BSD-3-Clause',
        url: 'https://maplibre.org/',
        note: () => t('Движок 2D/3D-карты'),
      },
      {
        name: 'PMTiles',
        license: 'BSD-3-Clause',
        url: 'https://github.com/protomaps/PMTiles',
        note: () => t('Офлайн-архивы карт'),
      },
      {
        name: 'OSRM',
        license: 'BSD-2-Clause',
        url: 'https://project-osrm.org/',
        note: () => t('Построение и альтернативы маршрутов'),
      },
      {
        name: 'Photon & Nominatim',
        license: 'Apache 2.0 / ODbL',
        url: 'https://photon.komoot.io/',
        note: () => t('Поиск адресов и мест'),
      },
      {
        name: 'AWS Terrain Tiles (Terrarium)',
        license: 'Public / CC',
        url: 'https://registry.opendata.aws/terrain-tiles/',
        note: () => t('Отмывка рельефа'),
      },
    ],
  },
  {
    title: () => t('Погода и данные'),
    items: [
      {
        name: 'RainViewer',
        license: 'Public API',
        url: 'https://www.rainviewer.com/',
        note: () => t('Радар осадков на карте'),
      },
      {
        name: 'Open-Meteo',
        license: 'CC BY 4.0',
        url: 'https://open-meteo.com/',
        note: () => t('Прогноз погоды и предупреждения'),
      },
      {
        name: 'BigDataCloud & GeoJS',
        license: 'Free API',
        url: 'https://www.bigdatacloud.com/',
        note: () => t('Определение города и региона'),
      },
      {
        name: 'MusicBrainz / Cover Art Archive / iTunes',
        license: 'CC0 / Public API',
        url: 'https://musicbrainz.org/',
        note: () => t('Обложки и метаданные треков'),
      },
    ],
  },
  {
    title: () => t('Библиотеки интерфейса'),
    items: [
      {
        name: 'React',
        license: 'MIT',
        url: 'https://react.dev/',
        note: () => t('Библиотека интерфейса'),
      },
      {
        name: 'Lucide',
        license: 'ISC',
        url: 'https://lucide.dev/',
        note: () => t('Набор иконок'),
      },
      {
        name: 'Tailwind CSS',
        license: 'MIT',
        url: 'https://tailwindcss.com/',
        note: () => t('Стилизация интерфейса'),
      },
      {
        name: 'Vite',
        license: 'MIT',
        url: 'https://vite.dev/',
        note: () => t('Сборщик приложения'),
      },
    ],
  },
];

export const AboutTab: React.FC<AboutTabProps> = ({
  lang,
  platformVendorBadge,
  settings,
  deviceFeatures,
  launcherStatus,
  headUnitPlatform,
  permissionsState,
  isNativeAndroid,
  totalIssueCount,
  updater,
  onOpenCrashLogs,
  onOpenSystemPermissions,
  onOpenFirstRunWizard,
  onUpdateSettings,
}) => {
  const [androidDetailsOpen, setAndroidDetailsOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const permSummary = permissionsState?.summary;
  const permPercent = permSummary && permSummary.total > 0
    ? Math.round((permSummary.granted / permSummary.total) * 100)
    : 0;

  const autoCheckUpdates = settings.systemSettings.autoCheckUpdates !== false;
  const currentVersion = updater.currentVersion || APP_VERSION;
  const checkedAt = updater.checkedAt ?? null;
  const isChecking = Boolean(updater.isChecking);
  const release = updater.latestRelease ?? null;
  const trust = evaluateReleaseTrust(release);
  const nativeState = updater.nativeUpdateState ?? null;
  const nativeStatus = nativeState?.status ?? 'idle';
  const isDownloading = nativeStatus === 'downloading' || nativeStatus === 'verifying';
  const isReadyApk = nativeStatus === 'ready' && Boolean(nativeState?.hasReadyApk);
  const needsInstallPerm = nativeStatus === 'needs_permission';
  const nativeProgress = Math.max(0, Math.min(100, nativeState?.progress ?? 0));

  const notesLines = release
    ? parseReleaseNotesLines(release.body, {
        lang,
        stripInstallFooter: isNativeAndroid,
      })
    : [];
  const visibleNotes = notesExpanded ? notesLines : notesLines.slice(0, 4);

  const androidShortLabel = deviceFeatures
    ? `${deviceFeatures.androidRelease} (API ${deviceFeatures.sdkInt})`
    : t('Веб-режим');

  const androidSubtitle = deviceFeatures
    ? t('Фактически: Android {} · посмотреть, что работает здесь', deviceFeatures.androidRelease)
    : t('Запущено в браузере · посмотреть сведения об устройстве');

  const handleToggleAutoCheck = () => {
    onUpdateSettings((prev) => ({
      ...prev,
      systemSettings: {
        ...prev.systemSettings,
        autoCheckUpdates: prev.systemSettings.autoCheckUpdates === false,
      },
    }));
  };

  const handleCheckUpdates = () => {
    if (isChecking) return;
    setNotice(null);
    if (typeof updater.checkForUpdates === 'function') {
      void updater.checkForUpdates(true);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          {t('О программе')}
        </h2>
      </div>

      {/* Head Unit Readiness Summary Card */}
      <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-[#2A2D36] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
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
              {permSummary.granted < permSummary.total ? (
                <button
                  type="button"
                  onClick={onOpenSystemPermissions}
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

      {/* Section: MOONDRIVE */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          MOONDRIVE
        </div>

        <div className="rounded-2xl bg-zinc-50 dark:bg-[#2A2D36] divide-y divide-zinc-200/80 dark:divide-zinc-700/70 overflow-hidden">
          {/* App Identity Row */}
          <div className="px-4 py-4 flex items-center gap-4">
            <MoonDriveAppIcon />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                MoonDrive · Auto Head Unit UI
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                {t('Бесплатно и с открытым кодом. Вторая жизнь для Android-устройств в автомобиле.')}
              </div>
            </div>
          </div>

          {/* Version */}
          <div className="min-h-[54px] px-4 py-3 flex items-center justify-between gap-4">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('Версия')}
            </span>
            <span className="text-sm font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
              {currentVersion}
            </span>
          </div>

          {/* Android Head Unit */}
          <div>
            <button
              type="button"
              onClick={() => setAndroidDetailsOpen((prev) => !prev)}
              aria-expanded={androidDetailsOpen}
              className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Android головного устройства')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                  {androidSubtitle}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-sm font-mono-tabular text-zinc-500 dark:text-zinc-400">
                  {androidShortLabel}
                </span>
                {androidDetailsOpen ? (
                  <ChevronDown className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                )}
              </div>
            </button>

            {androidDetailsOpen && (
              <div className="px-4 pb-3.5 pt-2 bg-zinc-100/60 dark:bg-black/15 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-zinc-600 dark:text-zinc-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500 dark:text-zinc-400">{t('Платформа')}</span>
                    <span className="font-mono-tabular font-medium text-right">{platformVendorBadge}</span>
                  </div>
                  {headUnitPlatform?.platformChip && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">{t('Чипсет')}</span>
                      <span className="font-mono-tabular font-medium text-right truncate">
                        {headUnitPlatform.platformChip}
                      </span>
                    </div>
                  )}
                  {deviceFeatures && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">{t('Устройство')}</span>
                      <span className="font-mono-tabular font-medium text-right truncate">
                        {deviceFeatures.manufacturer} {deviceFeatures.model}
                      </span>
                    </div>
                  )}
                  {isNativeAndroid && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">{t('Главный экран')}</span>
                      <span
                        className={`font-semibold ${
                          launcherStatus?.isDefaultLauncher
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {launcherStatus?.isDefaultLauncher
                          ? t('HOME активен')
                          : t('HOME не назначен')}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onOpenSystemPermissions}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  <span>{t('Открыть права и настройки системы')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Crash Log */}
          <button
            type="button"
            onClick={onOpenCrashLogs}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Журнал сбоев')}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {t('Неожиданные закрытия или зависания MoonDrive на этом устройстве')}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {totalIssueCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-mono-tabular font-semibold">
                  {totalIssueCount}
                </span>
              )}
              <span className="text-sm text-zinc-500 dark:text-zinc-400">{t('Смотреть')}</span>
              <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
            </div>
          </button>
        </div>
      </div>

      {/* Section: ОБНОВЛЕНИЯ */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {t('ОБНОВЛЕНИЯ')}
        </div>

        <div className="rounded-2xl bg-zinc-50 dark:bg-[#2A2D36] divide-y divide-zinc-200/80 dark:divide-zinc-700/70 overflow-hidden">
          {/* Auto-check toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={autoCheckUpdates}
            onClick={handleToggleAutoCheck}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Проверять обновления автоматически')}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {t('При открытии MoonDrive с интернетом, раз в день')}
              </div>
            </div>
            <ToggleTrack checked={autoCheckUpdates} className="shrink-0" />
          </button>

          {/* Check for updates row */}
          <button
            type="button"
            disabled={isChecking}
            onClick={handleCheckUpdates}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer disabled:opacity-70"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Проверить обновления')}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono-tabular">
                {checkedAt
                  ? t('Последняя проверка: {}', formatLastChecked(checkedAt))
                  : t('Ещё не проверялось')}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isChecking && (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
              )}
              {!isChecking && updater.status === 'up-to-date' && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('Актуально')}
                </span>
              )}
              {!isChecking && updater.status === 'update-available' && release && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {t('Доступна v{}', release.version)}
                </span>
              )}
              {!isChecking && updater.status === 'error' && (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {t('Ошибка')}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
            </div>
          </button>
        </div>

        {notice && (
          <div className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs text-zinc-700 dark:text-zinc-200">
            {notice}
          </div>
        )}

        {updater.error && (
          <div className="rounded-xl px-3.5 py-2.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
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

        {release && (updater.hasUpdate || isDownloading || isReadyApk || needsInstallPerm) && (
          <div className="p-4 rounded-2xl bg-emerald-500/[0.08] dark:bg-emerald-500/12 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Новая версия: {}', release.name)}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-[10px] font-mono-tabular text-zinc-700 dark:text-zinc-300">
                  {release.tagName}
                </span>
                {trust.tagStatus === 'verified' && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    {t('Тег подписан')}
                  </span>
                )}
              </div>
              {trust.sha256Hex && (
                <button
                  type="button"
                  onClick={() => {
                    void copyDiagnosticText(trust.sha256Hex!).then(() => {
                      setNotice(t('SHA-256 скопирован в буфер обмена'));
                    });
                  }}
                  className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>SHA-256: {trust.sha256Hex.slice(0, 8)}…</span>
                  <Copy className="w-3 h-3" />
                </button>
              )}
            </div>

            {visibleNotes.length > 0 && (
              <div className="space-y-1">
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

            {updater.canNativeSelfUpdate &&
              (isDownloading || needsInstallPerm || nativeStatus === 'error') && (
                <div className="rounded-xl p-2.5 bg-zinc-100/80 dark:bg-zinc-800/80 space-y-1.5">
                  {isDownloading && (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                          {nativeStatus === 'verifying'
                            ? t('Проверка SHA-256 и подписи APK…')
                            : t('Загрузка обновления… {}%', nativeProgress)}
                        </span>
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

            <div className="flex flex-wrap items-center gap-2">
              {release.apkAsset && trust.downloadAllowed && updater.canNativeSelfUpdate ? (
                isDownloading ? (
                  <button
                    type="button"
                    onClick={updater.cancelNativeDownload}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('Отменить')}
                  </button>
                ) : needsInstallPerm ? (
                  <button
                    type="button"
                    onClick={updater.openInstallPermission}
                    className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {t('Разрешить установку')}
                  </button>
                ) : isReadyApk ? (
                  <button
                    type="button"
                    onClick={updater.installReadyApk}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('Установить сейчас')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void updater.startNativeUpdate()}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('Скачать и установить APK')}
                    {release.apkAsset.size > 0 ? ` (${formatBytesRu(release.apkAsset.size)})` : ''}
                  </button>
                )
              ) : (
                release.apkAsset &&
                trust.downloadAllowed && (
                  <a
                    href={release.apkAsset.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('Скачать обновление APK')}
                    {release.apkAsset.size > 0 ? ` (${formatBytesRu(release.apkAsset.size)})` : ''}
                  </a>
                )
              )}

              <a
                href={release.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t('Страница релиза')}
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Section: СИСТЕМА */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {t('СИСТЕМА')}
        </div>

        <div className="rounded-2xl bg-zinc-50 dark:bg-[#2A2D36] divide-y divide-zinc-200/80 dark:divide-zinc-700/70 overflow-hidden">
          {onOpenFirstRunWizard && (
            <button
              type="button"
              onClick={onOpenFirstRunWizard}
              className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Мастер настройки (3 шага)')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {t('Повторно пройти настройку разрешений, автозапуска HOME и устройств авто')}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const bridge = getNativeBridge();
              if (bridge?.openSystemSettings) {
                bridge.openSystemSettings('main');
              } else {
                setNotice(t('Доступно только внутри собранного Android APK'));
              }
            }}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Системные настройки Android')}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {t('Быстрый переход в Wi-Fi, Bluetooth и параметры головного устройства.')}
              </div>
            </div>
            <Sliders className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
          </button>
        </div>
      </div>

      {/* Section: ЛИЦЕНЗИИ */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {t('ЛИЦЕНЗИИ')}
        </div>

        <div className="rounded-2xl bg-zinc-50 dark:bg-[#2A2D36] overflow-hidden">
          <button
            type="button"
            onClick={() => setLicensesOpen((prev) => !prev)}
            aria-expanded={licensesOpen}
            className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] car-transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <FileText className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Лицензии и благодарности')}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                  {t('Сторонние библиотеки, карты и сервисы данных')}
                </div>
              </div>
            </div>
            {licensesOpen ? (
              <ChevronDown className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
            )}
          </button>

          {licensesOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-zinc-200/80 dark:border-zinc-700/70 space-y-4">
              {LICENSE_GROUPS.map((group) => (
                <div key={group.title()} className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {group.title()}
                  </div>
                  <div className="rounded-xl bg-zinc-100/80 dark:bg-black/20 divide-y divide-zinc-200/70 dark:divide-zinc-700/60 overflow-hidden">
                    {group.items.map((item) => (
                      <a
                        key={item.name}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2.5 flex items-start justify-between gap-3 hover:bg-zinc-200/60 dark:hover:bg-white/[0.04] car-transition"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                            <span className="truncate">{item.name}</span>
                            <ExternalLink className="w-3 h-3 text-zinc-400 shrink-0" />
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                            {item.note()}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono-tabular font-semibold text-zinc-600 dark:text-zinc-300 px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-white/10 shrink-0">
                          {item.license}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
