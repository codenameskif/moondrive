import { FeatureHelp } from '../../../FeatureHelp';
import React, { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  FileText,
  HardDrive,
  RotateCcw,
  Share2,
  Upload,
} from 'lucide-react';
import type { LauncherSettings } from '../../../../types/launcher';
import type { SystemEventLogEntry } from '../../../../types/nativeBridge';
import type { AutoBackupMetadata } from '../../../../utils/backup';
import type { AppErrorLogEntry } from '../../../../utils/errorLog';
import { getAppLocale, t } from '../../../../utils/i18n';
import { formatBytesRu } from '../../../../utils/githubUpdater';
import {
  getLocalDbStats,
  optimizeLocalDb,
  type LocalDbStats,
} from '../../../../utils/localDb';
import { ToggleCard } from './ToggleCard';

export interface BackupTabProps {
  sys: LauncherSettings['systemSettings'];
  backupMsg: string | null;
  autoBackupMeta: AutoBackupMetadata;
  diagNotice: string | null;
  confirmAction: string | null;
  setConfirmAction: (key: string | null) => void;
  importInputRef: React.RefObject<HTMLInputElement | null>;
  appLogs: AppErrorLogEntry[];
  systemEvents: SystemEventLogEntry[];
  totalIssueCount: number;
  setApkSubTab: React.Dispatch<React.SetStateAction<'permissions' | 'diagnostics'>>;
  handleDownloadDiagnosticLog: () => void;
  handleCopyDiagnosticLog: () => Promise<void>;
  handleShareDiagnosticLog: () => Promise<void>;
  exportSettingsJson: (full:boolean) => void;
  handleImportJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRestoreAutoBackup: () => void;
  onOpenApkDiagnostics?: () => void;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  onResetDefaults: () => void;
}

export const BackupTab: React.FC<BackupTabProps> = ({
  sys,
  backupMsg,
  autoBackupMeta,
  diagNotice,
  confirmAction,
  setConfirmAction,
  importInputRef,
  appLogs,
  systemEvents,
  totalIssueCount,
  setApkSubTab,
  handleDownloadDiagnosticLog,
  handleCopyDiagnosticLog,
  handleShareDiagnosticLog,
  exportSettingsJson,
  handleImportJson,
  handleRestoreAutoBackup,
  onOpenApkDiagnostics,
  onUpdateSettings,
  onResetDefaults,
}) => {
    const [includePrivate,setIncludePrivate]=useState(false);
    const [dbStats, setDbStats] = useState<LocalDbStats | null>(null);
    const [dbOptimizing, setDbOptimizing] = useState(false);
    const [dbNotice, setDbNotice] = useState<string | null>(null);

    useEffect(() => {
      let active = true;
      void getLocalDbStats()
        .then((stats) => {
          if (active) setDbStats(stats);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, []);

    const handleOptimizeNow = async () => {
      if (dbOptimizing) return;
      setDbOptimizing(true);
      setDbNotice(null);
      try {
        const res = await optimizeLocalDb({ force: true });
        const stats = await getLocalDbStats();
        setDbStats(stats);
        if (!res.ok) {
          setDbNotice(t('Не удалось оптимизировать базу данных'));
        } else if (res.reclaimedBytes > 0) {
          setDbNotice(
            t('База оптимизирована · освобождено {}', formatBytesRu(res.reclaimedBytes)),
          );
        } else if (res.deletedExpired > 0 || res.deletedTelemetry > 0) {
          setDbNotice(
            t('База очищена · удалено записей: {}', res.deletedExpired + res.deletedTelemetry),
          );
        } else {
          setDbNotice(t('База уже оптимизирована'));
        }
      } catch {
        setDbNotice(t('Не удалось оптимизировать базу данных'));
      } finally {
        setDbOptimizing(false);
      }
    };

    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t('Копия и сброс')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('Резервная копия, диагностика ошибок и сброс настроек')}
          </p>
        </div>

        <div className="space-y-5">
            {/* Резервная копия */}
            <div className="space-y-3">
              <div className="text-sm font-semibold">{t('Резервная копия')}<FeatureHelp topic="backup" /></div>
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
                <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t('Сохранить копию')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Настройки, рабочие столы, автомобиль и ТО. Файл JSON не зашифрован.')}
                      <label className="flex items-center gap-2 min-h-11">
                        <input type="checkbox" checked={includePrivate} onChange={e=>setIncludePrivate(e.target.checked)}/>
                        {t('Полная копия с контактами, журналом звонков, местоположением и устройствами')}
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={()=>{exportSettingsJson(includePrivate);setIncludePrivate(false)}}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('Сохранить')}
                  </button>
                </div>

                <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t('Восстановить из копии')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('Восстановите всё после сброса экрана или перенесите на другой экран')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {t('Выбрать файл')}
                  </button>
                </div>

                <ToggleCard
                  grouped
                  label={t('Автоматическая копия')}
                  hint={
                    autoBackupMeta.exists && autoBackupMeta.savedAt
                      ? t(
                          'Локальный снимок на устройстве · {} · {}',
                          new Date(autoBackupMeta.savedAt).toLocaleTimeString(getAppLocale(), {
                            hour: '2-digit',
                            minute: '2-digit',
                          }),
                          formatBytesRu(autoBackupMeta.sizeBytes),
                        )
                      : sys.lastBackupAt
                        ? t(
                            'При каждом изменении копия обновляется на устройстве · сохранено {}',
                            new Date(sys.lastBackupAt).toLocaleTimeString(getAppLocale(), {
                              hour: '2-digit',
                              minute: '2-digit',
                            }),
                          )
                        : t('При каждом изменении копия обновляется на устройстве')
                  }
                  checked={sys.autoBackup}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, autoBackup: v },
                    }))
                  }
                />

                {autoBackupMeta.exists && (
                  <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t('Восстановить автокопию')}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {autoBackupMeta.savedAt
                          ? t(
                              'Снимок от {} · {}',
                              new Date(autoBackupMeta.savedAt).toLocaleString(getAppLocale(), {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              }),
                              formatBytesRu(autoBackupMeta.sizeBytes),
                            )
                          : t('Локальная копия готова к восстановлению')}
                      </div>
                    </div>
                    {confirmAction === 'restore-auto-backup' ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmAction(null);
                            handleRestoreAutoBackup();
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
                        >
                          {t('Подтвердить')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction(null)}
                          className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-700 text-xs font-medium cursor-pointer"
                        >
                          {t('Отмена')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmAction('restore-auto-backup')}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t('Восстановить')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {backupMsg && <div className="text-xs text-zinc-500 dark:text-zinc-400">{backupMsg}</div>}
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            {/* Локальная база данных */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('Локальная база данных')}</div>
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-700/80">
                <ToggleCard
                  grouped
                  label={t('Автооптимизация базы данных')}
                  hint={t('Сжимать и оптимизировать SQLite при запуске в простое')}
                  checked={sys.autoOptimizeDb !== false}
                  onChange={(v) =>
                    onUpdateSettings((p) => ({
                      ...p,
                      systemSettings: { ...p.systemSettings, autoOptimizeDb: v },
                    }))
                  }
                />

                <div className="py-3.5 px-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{t('Сжать и очистить сейчас')}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {dbStats
                        ? t(
                            'Записей телеметрии: {} · кэш карт: {}',
                            dbStats.telemetryCount,
                            formatBytesRu(
                              typeof dbStats.dbFileBytes === 'number' && dbStats.dbFileBytes > 0
                                ? dbStats.dbFileBytes
                                : dbStats.mapCacheBytes,
                            ),
                          )
                        : t('Удаление просроченного кэша и дефрагментация')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={dbOptimizing}
                    onClick={() => void handleOptimizeNow()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {dbOptimizing ? t('Оптимизация...') : t('Сжать')}
                  </button>
                </div>
              </div>
              {dbNotice && <div className="text-xs text-zinc-500 dark:text-zinc-400">{dbNotice}</div>}
            </div>

            {/* Логи и диагностика */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold"><span data-setting="logs">{t('Логи и отчёт об ошибках')}</span></div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Сохраните файл диагностики (ошибки JS/React, Android Core и OBD-II), чтобы приложить в чат для разбора.')}
                  </div>
                </div>
                {totalIssueCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-mono-tabular font-semibold">
                    {t('Ошибок: {}', totalIssueCount)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadDiagnosticLog}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('Скачать лог (.txt)')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareDiagnosticLog()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {t('Поделиться')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnosticLog()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {t('Копировать')}
                </button>
                {onOpenApkDiagnostics && (
                  <button
                    type="button"
                    onClick={() => {
                      setApkSubTab('diagnostics');
                      onOpenApkDiagnostics();
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {t('Открыть журнал ({})', appLogs.length + systemEvents.length)}
                  </button>
                )}
              </div>
              {diagNotice && (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-[#333742] rounded-xl px-3 py-2 break-all">
                  {diagNotice}
                </div>
              )}
            </div>

            {/* Сброс настроек */}
            <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-700/80">
              <div className="text-sm font-semibold">{t('Сброс настроек')}</div>
              {confirmAction === 'reset-defaults' ? (
                <div className="p-3.5 rounded-xl bg-red-500/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('Сбросить настройки? Данные автомобиля, ТО, аптечка, ключи и журналы сохранятся.')}
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmAction(null);
                        onResetDefaults();
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Сбросить настройки лаунчера')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('reset-defaults')}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t('Сбросить локальные настройки')}
                </button>
              )}
            </div>
        </div>
      </div>
    );
};
