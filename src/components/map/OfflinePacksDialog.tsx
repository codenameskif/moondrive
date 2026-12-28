import { importRoutingGraph } from '../../navigation/graphStorage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileArchive,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Route,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { MapPinSolid } from '../icons/SolidIcons';
import {
  OFFLINE_PACKS_EVENT,
  bboxAroundPoint,
  bboxAroundRoute,
  clearAllOfflineTileCache,
  deleteOfflinePack,
  downloadOfflineRegionPack,
  enumerateBboxTiles,
  enumerateRouteCorridorTiles,
  estimatePackSizeBytes,
  formatBytesCompact,
  getOfflineStorageEstimate,
  loadOfflinePacks,
  saveOfflinePacks,
  registerLocalPmtilesFile,
  registerRemotePmtilesUrl,
  type ActivePmtilesArchive,
  type OfflineDownloadProgress,
  type OfflineRegionPack,
} from '../../utils/offlineMapCache';
import { t, useLang } from '../../utils/i18n';

export interface OfflinePacksDialogProps {
  isOpen: boolean;
  onClose: () => void;
  centerLat: number;
  centerLon: number;
  routeCoords?: [number, number][];
  routeName?: string;
  isOffline: boolean;
  activePmtiles: ActivePmtilesArchive | null;
  onSelectPmtiles: (archive: ActivePmtilesArchive | null) => void;
  onFlyToBounds: (bbox: [number, number, number, number]) => void;
  surfaceCls: string;
}

type DetailPreset = 'highway' | 'city' | 'detail';

const DETAIL_PRESETS: Record<DetailPreset, { minZoom: number; maxZoom: number }> = {
  highway: { minZoom: 6, maxZoom: 12 },
  city: { minZoom: 8, maxZoom: 13 },
  detail: { minZoom: 9, maxZoom: 14 },
};

function getDetailPresetLabel(key: DetailPreset): string {
  switch (key) {
    case 'highway':
      return t('Трасса');
    case 'city':
      return t('Город');
    default:
      return t('Детали');
  }
}

export const OfflinePacksDialog: React.FC<OfflinePacksDialogProps> = ({
  isOpen,
  onClose,
  centerLat,
  centerLon,
  routeCoords,
  routeName,
  isOffline,
  activePmtiles,
  onSelectPmtiles,
  onFlyToBounds,
  surfaceCls,
}) => {
  useLang();

  const [packs, setPacks] = useState<OfflineRegionPack[]>(() => loadOfflinePacks());
  const [storageInfo, setStorageInfo] = useState<{ usageBytes: number; quotaBytes: number } | null>(
    null,
  );
  const [radiusKm, setRadiusKm] = useState<10 | 25 | 50>(25);
  const [detailPreset, setDetailPreset] = useState<DetailPreset>('highway');
  const [bufferKm, setBufferKm] = useState<5 | 10>(5);

  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pmtilesUrlInput, setPmtilesUrlInput] = useState('');
  const [pmtilesLoading, setPmtilesLoading] = useState(false);
  const [showUrlForm, setShowUrlForm] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshMeta = useCallback(() => {
    setPacks(loadOfflinePacks());
    void getOfflineStorageEstimate().then((est) => setStorageInfo(est));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    refreshMeta();
    window.addEventListener(OFFLINE_PACKS_EVENT, refreshMeta);
    return () => {
      window.removeEventListener(OFFLINE_PACKS_EVENT, refreshMeta);
    };
  }, [isOpen, refreshMeta]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const preset = DETAIL_PRESETS[detailPreset];

  const areaEstimate = useMemo(() => {
    const bbox = bboxAroundPoint(centerLat, centerLon, radiusKm);
    const { tiles, truncated } = enumerateBboxTiles(bbox, preset.minZoom, preset.maxZoom);
    return {
      bbox,
      count: tiles.length,
      truncated,
      bytes: estimatePackSizeBytes(tiles.length),
    };
  }, [centerLat, centerLon, radiusKm, preset.minZoom, preset.maxZoom]);

  const hasActiveRoute = Boolean(routeCoords && routeCoords.length >= 2);

  const routeEstimate = useMemo(() => {
    if (!routeCoords || routeCoords.length < 2) return null;
    const { tiles, truncated } = enumerateRouteCorridorTiles(
      routeCoords,
      bufferKm,
      preset.minZoom,
      preset.maxZoom,
    );
    return {
      bbox: bboxAroundRoute(routeCoords, bufferKm),
      count: tiles.length,
      truncated,
      bytes: estimatePackSizeBytes(tiles.length),
    };
  }, [routeCoords, bufferKm, preset.minZoom, preset.maxZoom]);

  const handleDownloadArea = async () => {
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setProgress({ done: 0, total: 1, bytes: 0, phase: 'metadata' });
    try {
      const regionWord = t('Регион');
      const kmWord = t('км');
      const pack = await downloadOfflineRegionPack(
        {
          name: `${regionWord} ${radiusKm} ${kmWord}`,
          kind: 'area',
          bbox: areaEstimate.bbox,
          minZoom: preset.minZoom,
          maxZoom: preset.maxZoom,
        },
        (p) => setProgress(p),
        controller.signal,
      );
      onFlyToBounds(pack.bbox);
      refreshMeta();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(t('Не удалось скачать тайлы региона'));
      }
    } finally {
      abortRef.current = null;
      setDownloading(false);
      setProgress(null);
    }
  };

  const handleDownloadRoute = async () => {
    if (!routeCoords || !routeEstimate) return;
    setErrorMsg(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setProgress({ done: 0, total: 1, bytes: 0, phase: 'metadata' });
    try {
      const pack = await downloadOfflineRegionPack(
        {
          name: routeName?.trim() || t('Маршрут'),
          kind: 'route',
          bbox: routeEstimate.bbox,
          routeCoords,
          bufferKm,
          minZoom: preset.minZoom,
          maxZoom: preset.maxZoom,
          includeHazards: true,
        },
        (p) => setProgress(p),
        controller.signal,
      );
      onFlyToBounds(pack.bbox);
      refreshMeta();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(t('Не удалось скачать тайлы региона'));
      }
    } finally {
      abortRef.current = null;
      setDownloading(false);
      setProgress(null);
    }
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setPmtilesLoading(true);
    try {
      if(file.name.toLowerCase().endsWith('.json')){
        const graph=await importRoutingGraph(file);
        saveOfflinePacks([{id:'routing-graph',name:graph.name,kind:'graph',bbox:graph.bbox,minZoom:0,maxZoom:0,tileCount:graph.edges,downloadedCount:graph.edges,bytes:file.size,createdAt:Date.now()},...loadOfflinePacks().filter(p=>p.id!=='routing-graph')]);
        refreshMeta();
        return;
      }
      const archive = await registerLocalPmtilesFile(file);
      onSelectPmtiles(archive);
      if (archive.bounds) onFlyToBounds(archive.bounds);
    } catch {
      setErrorMsg(file.name.toLowerCase().endsWith('.json') ? t('Недопустимый дорожный граф') : t('Не удалось открыть файл PMTiles'));
    } finally {
      setPmtilesLoading(false);
    }
  };

  const handleConnectRemotePmtiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmtilesUrlInput.trim()) return;
    setErrorMsg(null);
    setPmtilesLoading(true);
    try {
      const { archive } = await registerRemotePmtilesUrl(pmtilesUrlInput.trim());
      onSelectPmtiles(archive);
      if (archive.bounds) onFlyToBounds(archive.bounds);
      setPmtilesUrlInput('');
      setShowUrlForm(false);
      refreshMeta();
    } catch {
      setErrorMsg(t('Не удалось подключить архив PMTiles'));
    } finally {
      setPmtilesLoading(false);
    }
  };

  const handleActivateSavedPack = async (pack: OfflineRegionPack) => {
    setErrorMsg(null);
    if (pack.kind === 'pmtiles' && pack.pmtilesUrl) {
      setPmtilesLoading(true);
      try {
        const { archive } = await registerRemotePmtilesUrl(pack.pmtilesUrl, pack.name);
        onSelectPmtiles(archive);
        if (archive.bounds) onFlyToBounds(archive.bounds);
      } catch {
        setErrorMsg(t('Не удалось подключить архив PMTiles'));
      } finally {
        setPmtilesLoading(false);
      }
      return;
    }
    onSelectPmtiles(null);
    onFlyToBounds(pack.bbox);
  };

  const handleDeletePack = async (pack: OfflineRegionPack) => {
    if (pack.pmtilesUrl && activePmtiles?.url === pack.pmtilesUrl) {
      onSelectPmtiles(null);
    }
    await deleteOfflinePack(pack.id);
    refreshMeta();
  };

  const handleClearCache = async () => {
    await clearAllOfflineTileCache();
    refreshMeta();
  };

  if (!isOpen) return null;

  const progressPct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <div
      data-gesture-ignore="true"
      role="dialog"
      aria-label={t('Офлайн-пакеты регионов')}
      className={`absolute right-[74px] top-[68px] z-20 w-[min(340px,calc(100%-90px))] max-h-[calc(100%-144px)] overflow-y-auto car-scroll rounded-2xl p-3.5 flex flex-col gap-3 ${surfaceCls}`}
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <HardDrive className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
          <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
            {t('Офлайн-пакеты регионов')}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Закрыть')}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Offline / Storage Status Strip */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-200/55 dark:bg-white/6 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
        <span className="flex items-center gap-1.5 min-w-0">
          {isOffline ? (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="text-amber-700 dark:text-amber-300 truncate">{t('Нет сети')}</span>
            </>
          ) : (
            <span className="truncate">{t('Кэш тайлов активен')}</span>
          )}
        </span>
        {storageInfo && (
          <span className="font-mono-tabular opacity-80 shrink-0">
            {formatBytesCompact(storageInfo.usageBytes)}
          </span>
        )}
      </div>

      {/* Error */}
      {errorMsg && (
        <div className="shrink-0 px-2.5 py-2 rounded-xl bg-red-500/14 text-red-700 dark:text-red-300 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Download Progress */}
      {downloading && progress && (
        <div className="shrink-0 rounded-xl p-2.5 bg-zinc-200/65 dark:bg-white/8 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5 min-w-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-color)] shrink-0" />
              <span className="truncate">
                {progress.phase === 'metadata'
                  ? t('Подготовка...')
                  : progress.phase === 'hazards'
                    ? t('Сохранение знаков и лимитов...')
                    : `${progress.done} / ${progress.total} · ${formatBytesCompact(progress.bytes)}`}
              </span>
            </span>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer shrink-0"
            >
              {t('Отменить')}
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-zinc-300/80 dark:bg-white/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-color)] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Detail & Satellite Controls */}
      <div className="shrink-0 flex flex-col gap-2">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/60 dark:bg-white/8">
          {(['highway', 'city', 'detail'] as DetailPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              disabled={downloading}
              onClick={() => setDetailPreset(key)}
              aria-pressed={detailPreset === key}
              className={`h-8 rounded-lg text-xs font-semibold car-transition cursor-pointer disabled:opacity-50 ${
                detailPreset === key
                  ? 'bg-[var(--accent-color)] text-white shadow-sm'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              {getDetailPresetLabel(key)}
            </button>
          ))}
        </div>
      </div>

      {/* Save Around Current Area */}
      <div className="shrink-0 rounded-xl p-2.5 bg-zinc-200/50 dark:bg-white/6 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-100">
            <MapPinSolid className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
            {t('Вокруг текущей точки')}
          </span>
          <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-zinc-400">
            ~{areaEstimate.count} · ~{formatBytesCompact(areaEstimate.bytes)}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {([10, 25, 50] as Array<10 | 25 | 50>).map((r) => (
            <button
              key={r}
              type="button"
              disabled={downloading}
              onClick={() => setRadiusKm(r)}
              aria-pressed={radiusKm === r}
              className={`h-8 rounded-lg text-[11px] font-bold font-mono-tabular car-transition cursor-pointer ${
                radiusKm === r
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'bg-white/70 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-white/16'
              }`}
            >
              {r} {t('км')}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={downloading || isOffline}
          onClick={() => void handleDownloadArea()}
          className="w-full min-h-[40px] rounded-xl bg-[var(--accent-color)] text-white text-xs font-bold flex items-center justify-center gap-2 hover:opacity-92 active:scale-[0.98] car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{t('Скачать регион')}</span>
        </button>
      </div>

      {/* Save Along Active Route Corridor */}
      {hasActiveRoute && routeEstimate && (
        <div className="shrink-0 rounded-xl p-2.5 bg-zinc-200/50 dark:bg-white/6 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-100 min-w-0">
              <Route className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">{t('Вдоль маршрута')}</span>
            </span>
            <span className="text-[11px] font-mono-tabular text-zinc-600 dark:text-zinc-400 shrink-0">
              ~{routeEstimate.count} · ~{formatBytesCompact(routeEstimate.bytes)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {([5, 10] as Array<5 | 10>).map((b) => (
              <button
                key={b}
                type="button"
                disabled={downloading}
                onClick={() => setBufferKm(b)}
                aria-pressed={bufferKm === b}
                className={`h-8 rounded-lg text-[11px] font-bold font-mono-tabular car-transition cursor-pointer ${
                  bufferKm === b
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'bg-white/70 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-white/16'
                }`}
              >
                ±{b} {t('км')}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={downloading || isOffline}
            onClick={() => void handleDownloadRoute()}
            className="w-full min-h-[40px] rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-emerald-500 active:scale-[0.98] car-transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{t('Сохранить вдоль трассы')}</span>
          </button>
        </div>
      )}

      {/* PMTiles Archive Section */}
      <div className="shrink-0 flex flex-col gap-2">
        <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
          <FileArchive className="w-3.5 h-3.5 shrink-0" />
          PMTiles
        </span>

        {activePmtiles && (
          <div className="rounded-xl px-2.5 py-2 bg-emerald-500/14 text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="truncate">{activePmtiles.name}</span>
            <button
              type="button"
              onClick={() => onSelectPmtiles(null)}
              className="text-[11px] font-bold underline cursor-pointer shrink-0"
            >
              {t('Отключить')}
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".pmtiles,.json"
          onChange={(e) => void handleLocalFileChange(e)}
          className="hidden"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={pmtilesLoading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] px-2.5 rounded-xl bg-zinc-200/70 dark:bg-white/10 hover:bg-zinc-300/70 dark:hover:bg-white/16 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {pmtilesLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{t('Файл карты / графа')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowUrlForm((v) => !v)}
            className="min-h-[38px] px-2.5 rounded-xl bg-zinc-200/70 dark:bg-white/10 hover:bg-zinc-300/70 dark:hover:bg-white/16 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('По ссылке')}</span>
          </button>
        </div>

        {showUrlForm && (
          <form onSubmit={(e) => void handleConnectRemotePmtiles(e)} className="flex items-center gap-1.5">
            <input
              type="url"
              value={pmtilesUrlInput}
              onChange={(e) => setPmtilesUrlInput(e.target.value)}
              placeholder="https://.../region.pmtiles"
              className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white/10 text-zinc-100 placeholder:text-zinc-400 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={pmtilesLoading || !pmtilesUrlInput.trim()}
              className="h-9 px-3 rounded-xl bg-[var(--accent-color)] text-white text-xs font-bold cursor-pointer disabled:opacity-45 shrink-0"
            >
              {t('ОК')}
            </button>
          </form>
        )}
      </div>

      {/* Saved Packs List */}
      {packs.length > 0 && (
        <div className="shrink-0 flex flex-col gap-1.5">
          <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
            {t('Сохранённые пакеты')} ({packs.length})
          </span>
          <div className="flex flex-col gap-1">
            {packs.map((pack) => (
              <div
                key={pack.id}
                className="rounded-xl px-2.5 py-2 bg-zinc-200/55 dark:bg-white/6 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => void handleActivateSavedPack(pack)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {pack.name}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-zinc-600 dark:text-zinc-400">
                    {pack.kind === 'pmtiles'
                      ? `PMTiles · z${pack.minZoom}–${pack.maxZoom}`
                      : pack.kind === 'graph'
                        ? `Routing · ${formatBytesCompact(pack.bytes)}`
                        : `z${pack.minZoom}–${pack.maxZoom} · ${pack.downloadedCount}/${pack.tileCount}${pack.truncated?'*':''} · ${formatBytesCompact(pack.bytes)}`}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeletePack(pack)}
                  aria-label={t('Удалить пакет')}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clear All Cache */}
      <button
        type="button"
        disabled={downloading}
        onClick={() => void handleClearCache()}
        className="shrink-0 w-full min-h-[38px] px-3 py-2 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-200 bg-zinc-200/70 dark:bg-white/10 hover:bg-red-500/14 hover:text-red-600 dark:hover:text-red-300 car-transition cursor-pointer disabled:opacity-45"
      >
        <Trash2 className="w-3.5 h-3.5 shrink-0" />
        <span>{t('Очистить кэш тайлов')}</span>
      </button>
    </div>
  );
};
