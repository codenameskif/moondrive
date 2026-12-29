import React from 'react';
import {
  ArrowLeft,
  AudioLines,
  BookmarkPlus,
  FolderOpen,
  ListMusic,
  Radio,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { EQ_FREQ_LABELS, EQ_PRESET_BANDS } from '../../../data/defaults';
import type { FmPreset } from '../../../hooks/useAudioEngine';
import { useTimedConfirm } from '../../../hooks/useTimedConfirm';
import type {
  AudioSettings,
  EqPreset,
  MediaSource,
  MediaTrack,
  WidgetSize,
} from '../../../types/launcher';
import type {
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
} from '../../../types/nativeBridge';
import { t, useLang } from '../../../utils/i18n';
import type { SpeedVolumeStatus } from '../../../utils/speedVolume';
import type { VisualizerMode } from '../../../utils/visualizerMode';
import { SegmentedSwitch } from '../../SegmentedSwitch';
import { ToggleSlider } from '../../ToggleSlider';
import { ToggleSwitch } from '../../ToggleSwitch';
import { MediaSpectrumCanvas } from '../MediaSpectrumCanvas';
import { WidgetSizeButton } from '../WidgetSizeButton';
import { formatTime } from './mediaHelpers';

export type MediaRightView = 'list' | 'visual' | 'dsp';

interface MediaRightPanelProps {
  size: WidgetSize;
  rightView: MediaRightView;
  onRightViewChange: (view: MediaRightView) => void;
  isStandaloneFullScreen: boolean;
  onCycleSize: () => void;
  tracks: MediaTrack[];
  track: MediaTrack | null;
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  externalMedia: ExternalMediaSessionState | null;
  externalMediaHistory: ExternalMediaHistoryItem[];
  usingExternalMedia: boolean;
  audioSettings: AudioSettings;
  speedVolumeStatus?: SpeedVolumeStatus;
  bgSpectrumPlaying: boolean;
  reduceMotion: boolean;
  visualizerMode: VisualizerMode;
  onVisualizerModeChange: (mode: VisualizerMode) => void;
  onOpenVisualizerFullscreen: () => void;
  readSpectrum?: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform?: (target: Uint8Array<ArrayBuffer>) => boolean;
  onSelectTrack: (idx: number) => void;
  onSkipToExternalQueueItem?: (queueId: number) => void;
  onClearExternalMediaHistory?: () => void;
  onPickFiles: () => void;
  onFmChange?: (freq: string) => void;
  onSaveFmPreset?: (name: string) => void;
  onRemoveFmPreset?: (freq: string) => void;
  onOpenFullMedia: () => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
}

function MediaTrackList({tracks,track,onSelectTrack}:{tracks:MediaTrack[];track:MediaTrack|null;onSelectTrack:(idx:number)=>void}){
  const container=React.useRef<HTMLDivElement|null>(null);
  const firstRef=React.useRef<HTMLButtonElement|null>(null);
  const [scroll,setScroll]=React.useState(0);
  const [viewport,setViewport]=React.useState(500);
  const [stride,setStride]=React.useState(70);
  const [gap,setGap]=React.useState(8);
  const windowed=tracks.length>200;
  const start=windowed?Math.max(0,Math.min(tracks.length-1,Math.floor(scroll/stride)-8)):0;
  const end=windowed?Math.min(tracks.length,start+Math.ceil(viewport/stride)+20):tracks.length;
  React.useLayoutEffect(()=>{
    if(!windowed||!container.current)return;
    const el=container.current;
    const measure=()=>{
      const spacing=Number.parseFloat(getComputedStyle(el).rowGap)||8;
      const height=firstRef.current?.getBoundingClientRect().height??0;
      if(height>5){setStride(Math.max(16,height+spacing));setGap(spacing);}
      if(el.clientHeight>0)setViewport(el.clientHeight);
      setScroll(el.scrollTop);
    };
    measure();
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(measure);
      observer.observe(el);if(firstRef.current)observer.observe(firstRef.current);
      return()=>observer.disconnect();
    }
    window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);
  },[windowed,start,tracks.length]);
  return <div ref={container} className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1"
      onScroll={windowed?e=>setScroll(e.currentTarget.scrollTop):undefined}>
    {start>0&&<div aria-hidden style={{height:Math.max(0,start*stride-gap),flexShrink:0}}/>}
    {tracks.slice(start,end).map((item,i)=>{const idx=start+i;return (
            <button
              key={item.id}
              ref={windowed&&idx===start?firstRef:undefined}
              style={windowed?{flexShrink:0}:undefined}
              type="button"
              onClick={() => onSelectTrack(idx)}
              className={`p-3 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer car-transition ${
                track && item.id === track.id
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'bg-zinc-100/85 hover:bg-zinc-200/70 dark:bg-[#222222] dark:hover:bg-[#2A2A2A] text-zinc-800 dark:text-zinc-200'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{item.title}</div>
                <div className="text-xs opacity-70 truncate">{item.artist}</div>
              </div>
              <span className="font-mono-tabular text-xs shrink-0">
                {item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
              </span>
            </button>
    );})}
    {end<tracks.length&&<div aria-hidden style={{height:Math.max(0,(tracks.length-end)*stride-gap),flexShrink:0}}/>}
  </div>;
}

export const MediaRightPanel = React.memo<MediaRightPanelProps>(({
  size,
  rightView,
  onRightViewChange,
  isStandaloneFullScreen,
  onCycleSize,
  tracks,
  track,
  activeSource,
  fmFrequency,
  fmPresets,
  externalMedia,
  externalMediaHistory,
  usingExternalMedia,
  audioSettings,
  speedVolumeStatus,
  bgSpectrumPlaying,
  reduceMotion,
  visualizerMode,
  onVisualizerModeChange,
  onOpenVisualizerFullscreen,
  readSpectrum,
  readWaveform,
  onSelectTrack,
  onSkipToExternalQueueItem,
  onClearExternalMediaHistory,
  onPickFiles,
  onFmChange,
  onSaveFmPreset,
  onRemoveFmPreset,
  onOpenFullMedia,
  onAudioChange,
}) => {
  useLang();
  const [confirmRemoveFmFreq, setConfirmRemoveFmFreq] = useTimedConfirm<string>();

  const applyPreset = (preset: Exclude<EqPreset, 'custom'>) => {
    onAudioChange({
      eqPreset: preset,
      eqBands: [...EQ_PRESET_BANDS[preset]],
    });
  };

  const updateBand = (index: number, val: number) => {
    const next = [...audioSettings.eqBands] as [number, number, number, number, number];
    next[index] = val;
    onAudioChange({ eqPreset: 'custom', eqBands: next });
  };

  const headingLabel =
    rightView === 'visual'
      ? t('Визуализация')
      : rightView === 'dsp'
        ? t('DSP / Эквалайзер')
        : activeSource === 'fm'
          ? t('Станции ({})', fmPresets.length)
          : usingExternalMedia && externalMedia?.active
            ? (externalMedia.queue?.length ?? 0) > 0
              ? externalMedia.queueTitle
                ? `${externalMedia.queueTitle} (${externalMedia.queue!.length})`
                : t('Очередь ({})', externalMedia.queue!.length)
              : externalMediaHistory.length > 0
                ? t('История ({})', externalMediaHistory.length)
                : t('Очередь (0)')
            : t('Треки ({})', tracks.length);

  return (
    <div className="vision-media-right min-h-0 h-full flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap sm:flex-nowrap">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="text-xs sm:text-[13px] font-semibold text-zinc-700 dark:text-zinc-300 truncate">
            {headingLabel}
          </span>
          {rightView === 'list' &&
            usingExternalMedia &&
            externalMedia?.active &&
            (externalMedia.queue?.length ?? 0) === 0 &&
            externalMediaHistory.length > 0 &&
            onClearExternalMediaHistory && (
              <button
                type="button"
                onClick={onClearExternalMediaHistory}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer shrink-0 car-transition"
              >
                {t('Очистить')}
              </button>
            )}
          {rightView === 'list' &&
            !(usingExternalMedia && externalMedia?.active) &&
            activeSource !== 'bluetooth' &&
            activeSource !== 'fm' && (
              <button
                type="button"
                onClick={onPickFiles}
                className="text-xs font-semibold text-[var(--accent-color)] hover:opacity-80 inline-flex items-center gap-1 cursor-pointer shrink-0 car-transition"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {t('Добавить')}
              </button>
            )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <SegmentedSwitch<MediaRightView>
            value={rightView}
            options={[
              { value: 'list', label: t('Список'), icon: <ListMusic className="w-3.5 h-3.5" /> },
              { value: 'visual', label: t('Визуал'), icon: <AudioLines className="w-3.5 h-3.5" /> },
              { value: 'dsp', label: 'DSP', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
            ]}
            onChange={onRightViewChange}
            size="xs"
            className="shrink-0"
            ariaLabel={t('Режим правой панели плеера')}
          />
          {isStandaloneFullScreen ? (
            <button
              type="button"
              onClick={onCycleSize}
              className="h-8 px-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-[#222222] dark:hover:bg-[#2A2A2A] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{t('На главную')}</span>
            </button>
          ) : (
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          )}
        </div>
      </div>

      {rightView === 'visual' ? (
        <MediaSpectrumCanvas
          variant="panel"
          isPlaying={bgSpectrumPlaying}
          reduceMotion={reduceMotion}
          readSpectrum={readSpectrum}
          readWaveform={readWaveform}
          activeSource={activeSource}
          usingExternalMedia={usingExternalMedia}
          hasTrack={Boolean(track)}
          fmFrequency={fmFrequency}
          mode={visualizerMode}
          onModeChange={onVisualizerModeChange}
          onCanvasClick={onOpenVisualizerFullscreen}
        />
      ) : rightView === 'dsp' ? (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 overflow-y-auto car-scroll pr-1">
          <SegmentedSwitch<EqPreset>
            value={audioSettings.eqPreset}
            options={[
              { value: 'flat', label: t('Ровный') },
              { value: 'bass', label: t('Бас') },
              { value: 'vocal', label: t('Вокал') },
              { value: 'stage', label: t('Сцена') },
            ]}
            onChange={(preset) => {
              if (preset !== 'custom') applyPreset(preset);
            }}
            size="sm"
            fullWidth
            ariaLabel={t('Пресеты эквалайзера')}
          />

          <div className="rounded-2xl bg-zinc-100/80 dark:bg-white/[0.06] p-3.5 space-y-2.5">
            {EQ_FREQ_LABELS.map((freq, idx) => (
              <div key={freq} className="flex items-center gap-2.5">
                <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-400 w-14 shrink-0">
                  {t(freq)}
                </span>
                <ToggleSlider
                  min={-12}
                  max={12}
                  value={audioSettings.eqBands[idx]}
                  onChange={(next) => updateBand(idx, next)}
                  ariaLabel={t('Эквалайзер {}', t(freq))}
                  size="sm"
                  className="flex-1"
                />
                <span className="font-mono-tabular text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 w-8 text-right">
                  {audioSettings.eqBands[idx] > 0
                    ? `+${audioSettings.eqBands[idx]}`
                    : audioSettings.eqBands[idx]}
                </span>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-zinc-100/80 dark:bg-white/[0.06] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t('Баланс (Л / П)')}
              </span>
              <ToggleSlider
                min={-10}
                max={10}
                value={audioSettings.balanceX}
                onChange={(next) => onAudioChange({ balanceX: next })}
                ariaLabel={t('Баланс левый правый')}
                size="sm"
                className="flex-1 max-w-[180px]"
              />
              <span className="font-mono-tabular text-xs font-semibold text-zinc-800 dark:text-zinc-200 w-7 text-right">
                {audioSettings.balanceX}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate">
                  {t('Компенсация громкости от скорости')}
                </span>
                {audioSettings.speedVolumeComp &&
                  speedVolumeStatus &&
                  speedVolumeStatus.boost > 0 && (
                    <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent-color)] shrink-0">
                      +{speedVolumeStatus.boost}%
                    </span>
                  )}
              </div>
              <ToggleSwitch
                checked={audioSettings.speedVolumeComp}
                onChange={(next) => onAudioChange({ speedVolumeComp: next })}
                ariaLabel={t('Компенсация громкости от скорости')}
                size="sm"
              />
            </div>
          </div>
        </div>
      ) : activeSource === 'fm' ? (
        fmPresets.length > 0 ? (
          <div className="flex-1 min-h-0 overflow-y-auto car-scroll grid grid-cols-1 lg:grid-cols-2 gap-2 content-start pr-1">
            {fmPresets.map((p) => (
              <div
                key={p.freq}
                className={`p-3 rounded-xl flex items-center justify-between gap-2 car-transition ${
                  fmFrequency === p.freq
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'bg-zinc-100/85 hover:bg-zinc-200/70 dark:bg-[#222222] dark:hover:bg-[#2A2A2A] text-zinc-800 dark:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onFmChange?.(p.freq)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold truncate">{p.name}</span>
                  <span className="font-mono-tabular text-xs shrink-0">{t('{} МГц', p.freq)}</span>
                </button>
                {onRemoveFmPreset &&
                  (confirmRemoveFmFreq === p.freq ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRemoveFmFreq(null);
                          onRemoveFmPreset(p.freq);
                        }}
                        className="min-h-[30px] px-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {t('Удалить')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveFmFreq(null)}
                        className="min-h-[30px] px-2 rounded-lg bg-zinc-200/70 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-[11px] font-medium cursor-pointer"
                      >
                        {t('Нет')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveFmFreq(p.freq)}
                      aria-label={t('Удалить {}', p.name)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center opacity-70 hover:opacity-100 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Radio className="w-7 h-7 opacity-40" />
            <span>{t('Сохранённых FM станций нет')}</span>
            {onSaveFmPreset ? (
              <button
                type="button"
                onClick={() => onSaveFmPreset(`FM ${fmFrequency}`)}
                className="min-h-[34px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {t('Сохранить {} МГц', fmFrequency)}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenFullMedia}
                className="min-h-[32px] px-3 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium cursor-pointer"
              >
                {t('Открыть FM-тюнер')}
              </button>
            )}
          </div>
        )
      ) : usingExternalMedia && externalMedia?.active ? (
        (externalMedia.queue?.length ?? 0) > 0 ? (
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1">
            {externalMedia.queue!.map((item, idx) => {
              const isActiveItem =
                externalMedia.activeQueueItemId != null
                  ? item.queueId === externalMedia.activeQueueItemId
                  : item.title === externalMedia.title &&
                    (!item.artist || item.artist === externalMedia.artist);
              const canJump =
                Number.isSafeInteger(item.queueId) &&
                item.queueId >= 0 &&
                typeof onSkipToExternalQueueItem === 'function';
              return (
                <button
                  key={`${item.queueId}-${idx}`}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) onSkipToExternalQueueItem(item.queueId);
                  }}
                  className={`p-3 rounded-xl flex items-center justify-between gap-3 text-left car-transition ${
                    canJump ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isActiveItem
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'bg-zinc-100/85 hover:bg-zinc-200/70 dark:bg-[#222222] dark:hover:bg-[#2A2A2A] text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="text-xs opacity-70 truncate">
                      {item.artist || externalMedia.appName || externalMedia.packageName || 'MediaSession'}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs shrink-0">
                    {item.durationSec && item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : externalMediaHistory.length > 0 ? (
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto car-scroll pr-1">
            <div className="px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-white/[0.06] text-[11px] text-zinc-600 dark:text-zinc-400">
              {t(
                '{} не передаёт полный плейлист — показана история прослушивания',
                externalMedia.appName || externalMedia.packageName || t('Внешний плеер'),
              )}
            </div>
            {externalMediaHistory.map((item) => {
              const isCurrentHistoryItem =
                item.title === externalMedia.title &&
                (!externalMedia.artist || item.artist === externalMedia.artist) &&
                (!externalMedia.packageName || item.packageName === externalMedia.packageName);
              return (
                <div
                  key={item.key}
                  className={`p-3 rounded-xl flex items-center justify-between gap-3 text-left ${
                    isCurrentHistoryItem
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'bg-zinc-100/85 dark:bg-[#222222] text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="text-xs opacity-70 truncate">
                      {item.artist}
                      {item.appName && item.appName !== item.artist ? ` · ${item.appName}` : ''}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs shrink-0">
                    {item.durationSec && item.durationSec > 0 ? formatTime(item.durationSec) : '—:—'}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 px-4 text-xs text-zinc-500 dark:text-zinc-400">
            <ListMusic className="w-7 h-7 opacity-40" />
            <span>
              {t(
                '{} не передаёт список треков через MediaSession',
                externalMedia.appName || externalMedia.packageName || t('Внешний плеер'),
              )}
            </span>
          </div>
        )
      ) : tracks.length === 0 ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <ListMusic className="w-7 h-7 opacity-40" />
          <span>
            {activeSource === 'bluetooth'
              ? t('Список треков недоступен для BT Audio')
              : t('Список воспроизведения пуст')}
          </span>
          {activeSource !== 'bluetooth' && (
            <button
              type="button"
              onClick={onPickFiles}
              className="min-h-[34px] px-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t('Выбрать файлы')}
            </button>
          )}
        </div>
      ) : (
        <MediaTrackList tracks={tracks} track={track} onSelectTrack={onSelectTrack}/>
      )}
    </div>
  );
});
