import { commandNativeMusic, isNativeMusic, MUSIC_PREFS, parseNativeMusicState, readMusicPrefs, readNativeMusicLibrary, readNativeMusicProgress, readNativeMusicResume } from '../utils/nativeMusic';
import { loadMediaLibrary, mediaFileId, queueMediaImport, readMediaResume, saveMediaResume } from '../utils/mediaLibrary';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { isHostForeground, subscribeHostForeground, useHostForeground } from './useHostForeground';
import { EQ_FREQ_LABELS } from '../data/defaults';
import type { AudioSettings, MediaSource, MediaTrack } from '../types/launcher';
import type {
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
  NativeMediaControlAction,
} from '../types/nativeBridge';
import { BACKUP_RESTORED_EVENT, notifyExtraStoreDirty, sanitizeFmPresets } from '../utils/backup';
import { buildCoverQueryParts, fetchAlbumCoverArt, getCachedCoverArt } from '../utils/coverArt';
import { recordAppError, safeLocalStorageSet } from '../utils/errorLog';
import { t } from '../utils/i18n';
import { getNativeBridge, parseBridgePayload, subscribeNativeEvent } from '../utils/nativeBridge';
import {
  createInitialSpeedVolumeState,
  normalizeSpeedVolumeSettings,
  resolveSpeedForVolume,
  stepSpeedVolume,
  type ResolvedSpeedVolumeSource,
  type SpeedVolumeState,
} from '../utils/speedVolume';

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];
const FM_PRESETS_KEY = 'moondrive_fm_presets_v1';
const LEGACY_FM_PRESETS_KEY = 'monodrive_fm_presets_v1';
const EXTERNAL_MEDIA_HISTORY_KEY = 'moondrive_external_media_history_v1';
const MAX_EXTERNAL_HISTORY = 30;

export interface FmPreset {
  freq: string;
  name: string;
}

function loadFmPresets(): FmPreset[] {
  try {
    const raw =
      localStorage.getItem(FM_PRESETS_KEY) ??
      localStorage.getItem(LEGACY_FM_PRESETS_KEY);
    if (!raw) return [];
    return sanitizeFmPresets(JSON.parse(raw));
  } catch {
    return [];
  }
}

function loadExternalMediaHistory(): ExternalMediaHistoryItem[] {
  try {
    const raw = localStorage.getItem(EXTERNAL_MEDIA_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ExternalMediaHistoryItem => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (
          typeof rec.key === 'string' &&
          typeof rec.title === 'string' &&
          rec.title.trim().length > 0 &&
          typeof rec.artist === 'string' &&
          typeof rec.playedAt === 'number'
        );
      })
      .slice(0, MAX_EXTERNAL_HISTORY);
  } catch {
    return [];
  }
}

export function useAudioProgress(
  getElapsedSec?: () => number,
  subscribeElapsed?: (listener: () => void) => () => void,
  fallbackSec = 0,
): number {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!subscribeElapsed) return () => {};
      return subscribeElapsed(onStoreChange);
    },
    [subscribeElapsed],
  );
  const getSnapshot = useCallback(
    () => (getElapsedSec ? getElapsedSec() : fallbackSec),
    [getElapsedSec, fallbackSec],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useAudioEngine(
  audioSettings: AudioSettings,
  speedKmh: number | null,
  interceptExternalMedia = true,
  autoFetchCovers = true,
  speedInputs?: { obdSpeedKmh?: number | null; gpsSpeedKmh?: number | null },
  duckingFactor = 1,
) {
  const foreground = useHostForeground();
  const [tracks, setTracks] = useState<MediaTrack[]>([]);
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(()=>readMusicPrefs().shuffle);
  const [repeat, setRepeat] = useState<boolean>(()=>readMusicPrefs().repeat);
  const [likedIds, setLikedIds] = useState<string[]>(()=>readMusicPrefs().likedIds);
  const [activeSource, setActiveSource] = useState<MediaSource>('local');
  const [fmFrequency, setFmFrequencyState] = useState<string>('87.5');
  const [fmPresets, setFmPresets] = useState<FmPreset[]>(() => loadFmPresets());
  const [externalMedia, setExternalMedia] = useState<ExternalMediaSessionState | null>(null);
  const [externalMediaHistory, setExternalMediaHistory] = useState<ExternalMediaHistoryItem[]>(() =>
    loadExternalMediaHistory(),
  );
  const [fetchedArtwork, setFetchedArtwork] = useState<{ key: string; url: string } | null>(null);

  const pendingResumeRef = useRef<ReturnType<typeof readMediaResume>|undefined>(undefined);
  if(pendingResumeRef.current===undefined){
    const web=readMediaResume();
    let native:ReturnType<typeof readNativeMusicResume>=null;
    try{native=readNativeMusicResume();}catch{/* older bridge */}
    pendingResumeRef.current=native&&(!web||native.at>=web.at)?native:web;
  }
  const nativeStateRef=useRef<ReturnType<typeof parseNativeMusicState>>(null);
  const expectedNativeRef=useRef<{id:string;until:number}|null>(null);
  const sourceRef=useRef(activeSource);sourceRef.current=activeSource;
  useEffect(()=>{
    safeLocalStorageSet(MUSIC_PREFS,JSON.stringify({shuffle,repeat,likedIds}));
  },[shuffle,repeat,likedIds]);
  const lastMediaSaveRef = useRef(0);
  const localElapsedRef = useRef<number>(0);
  const externalElapsedRef = useRef<number>(0);
  const elapsedListenersRef = useRef<Set<() => void>>(new Set());

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const tracksRef = useRef<MediaTrack[]>([]);
  tracksRef.current = tracks;
  const prevExternalMediaRef = useRef<ExternalMediaSessionState | null>(null);
  const lastExternalSeekRef = useRef<{ targetSec: number; at: number } | null>(null);
  const externalSeekTimerRef = useRef<number | null>(null);
  const lastExternalSeekSentAtRef = useRef<number>(0);
  const pendingExternalSeekSecRef = useRef<number | null>(null);
  const pausedBySleepRef = useRef<boolean>(false);
  const sleepTrackRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled=false;
    const timer=setTimeout(()=>{
      void loadMediaLibrary().then(restored=>{
        if(cancelled){restored.forEach(t=>t.url&&URL.revokeObjectURL(t.url));return;}
        if(!restored.length)return;
        const current=tracksRef.current;
        const accepted=restored.filter(t=>{
          if(!current.some(x=>x.id===t.id))return true;
          if(t.url)URL.revokeObjectURL(t.url);
          return false;
        });
        if(!current.length){
          const match=accepted.findIndex(x=>x.id===pendingResumeRef.current?.id);
          if(match>=0)setTrackIndex(match);
          setTracks(accepted);
        }else{
          setTracks(prev=>[...prev,...accepted.filter(t=>!prev.some(p=>p.id===t.id))]);
        }
      }).catch(()=>{});
    },1200);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[]);

  const localTrack: MediaTrack | null = tracks[trackIndex] ?? null;
  const nativeLocal=isNativeMusic(localTrack);
  useEffect(()=>{
    if(!getNativeBridge()?.getNativeMusicPage)return;
    let controller:AbortController|null=null, timer:ReturnType<typeof setTimeout>|undefined;
    let closed=false;
    const reload=()=>{
      if(closed||!isHostForeground())return;
      controller?.abort();if(timer!==undefined)clearTimeout(timer);
      timer=setTimeout(()=>{
        const current=new AbortController();controller=current;
        void readNativeMusicLibrary(current.signal).then(list=>{
          if(closed||current.signal.aborted||!list||!isHostForeground())return;
          setTracks(prev=>{
            const selected=prev[trackIndexRef.current]?.id;
            const oldNative=new Map(prev.filter(isNativeMusic).map(t=>[t.id,t]));
            const next=[...prev.filter(t=>!isNativeMusic(t)),...list.map(t=>{
              const old=oldNative.get(t.id);
              if(old&&old.title===t.title&&old.artist===t.artist&&old.album===t.album&&old.genre===t.genre&&old.durationSec===t.durationSec&&old.source===t.source)return old;
              return old?{...t,...(old.coverArtUrl?{coverArtUrl:old.coverArtUrl}:{}),...(old.lyrics?{lyrics:old.lyrics}:{}),...(old.artist&&!t.artist?{title:old.title,artist:old.artist,album:old.album,durationSec:old.durationSec,genre:old.genre}:{})}:t;
            })];
            const wanted=nativeStateRef.current?.id||pendingResumeRef.current?.id||selected;
            const index=next.findIndex(t=>t.id===wanted);
            if(index>=0)setTrackIndex(index);
            else if(trackIndexRef.current>=next.length)setTrackIndex(0);
            if(index>=0&&(!prev.length||pendingResumeRef.current?.id===next[index].id)&&next[index].source==='usb')setActiveSource('usb');
            return next.length===prev.length&&next.every((t,i)=>t===prev[i])?prev:next;
          });
        }).catch(()=>{});
      },200);
    };
    window.addEventListener('moondrive:music-library',reload);
    const unsub=subscribeHostForeground(active=>{if(active)reload();else{controller?.abort();if(timer!==undefined)clearTimeout(timer);}});
    reload();
    return()=>{closed=true;controller?.abort();if(timer!==undefined)clearTimeout(timer);unsub();window.removeEventListener('moondrive:music-library',reload);};
  },[]);

  const usingExternalMedia =
    interceptExternalMedia &&
    Boolean(externalMedia?.active) &&
    activeSource !== 'fm' &&
    (!localTrack || activeSource === 'bluetooth');

  const hasNativeMediaBridge = typeof getNativeBridge()?.mediaControl === 'function';
  const canControlExternalMedia =
    usingExternalMedia ||
    (interceptExternalMedia &&
      hasNativeMediaBridge &&
      activeSource !== 'fm' &&
      (!localTrack || activeSource === 'bluetooth'));

  useEffect(()=>{
    if(activeSource==='bluetooth'||activeSource==='fm'||usingExternalMedia){
      const element=audioElRef.current;
      if(element&&!element.paused){element.pause();setIsPlaying(false);}
      if(nativeStateRef.current?.armed||expectedNativeRef.current){expectedNativeRef.current={id:'',until:Date.now()+5000};commandNativeMusic('stop');setIsPlaying(false);}
    }
  },[activeSource,usingExternalMedia]);

  const rawCurrentTrack: MediaTrack | null = useMemo(
    () =>
      usingExternalMedia && externalMedia
        ? {
            id: `ext-${externalMedia.packageName || 'session'}`,
            title: externalMedia.title || externalMedia.appName || t('Внешний плеер'),
            artist: externalMedia.artist || externalMedia.appName || 'Android MediaSession',
            album: externalMedia.album || externalMedia.appName || '',
            durationSec: externalMedia.durationSec ?? 0,
            source: 'bluetooth',
            coverTint: '#18181B',
            coverArtUrl: externalMedia.artworkDataUrl,
          }
        : localTrack,
    [usingExternalMedia, externalMedia, localTrack],
  );

  const hasNativeArtwork = Boolean(usingExternalMedia && externalMedia?.artworkDataUrl);
  const coverLookupParts = useMemo(() => {
    if (!autoFetchCovers || activeSource === 'fm' || hasNativeArtwork || !rawCurrentTrack || rawCurrentTrack.coverArtUrl) {
      return null;
    }
    return buildCoverQueryParts(rawCurrentTrack.artist, rawCurrentTrack.title);
  }, [
    autoFetchCovers,
    activeSource,
    hasNativeArtwork,
    rawCurrentTrack?.artist,
    rawCurrentTrack?.title,
    rawCurrentTrack?.coverArtUrl,
  ]);

  useEffect(() => {
    if (!coverLookupParts) {
      setFetchedArtwork(null);
      return;
    }
    const cached = getCachedCoverArt(coverLookupParts.artist, coverLookupParts.title);
    if (typeof cached === 'string') {
      setFetchedArtwork({ key: coverLookupParts.cacheKey, url: cached });
      return;
    }
    if (cached === null) {
      setFetchedArtwork(null);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setFetchedArtwork(null);
      return;
    }

    setFetchedArtwork(null);
    const controller = new AbortController();
    void fetchAlbumCoverArt(
      coverLookupParts.artist,
      coverLookupParts.title,
      controller.signal,
    ).then((url) => {
      if (!controller.signal.aborted && url) {
        setFetchedArtwork({ key: coverLookupParts.cacheKey, url });
      }
    });
    return () => controller.abort();
  }, [coverLookupParts]);

  const resolvedCoverArt = hasNativeArtwork
    ? externalMedia?.artworkDataUrl
    : coverLookupParts && fetchedArtwork?.key === coverLookupParts.cacheKey
      ? fetchedArtwork.url
      : undefined;

  const currentTrack: MediaTrack | null = useMemo(
    () =>
      rawCurrentTrack
        ? resolvedCoverArt && rawCurrentTrack.coverArtUrl !== resolvedCoverArt
          ? { ...rawCurrentTrack, coverArtUrl: resolvedCoverArt }
          : rawCurrentTrack
        : null,
    [rawCurrentTrack, resolvedCoverArt],
  );

  const resolvedExternalMedia: ExternalMediaSessionState | null = useMemo(
    () =>
      externalMedia &&
      usingExternalMedia &&
      !externalMedia.artworkDataUrl &&
      resolvedCoverArt
        ? { ...externalMedia, artworkDataUrl: resolvedCoverArt }
        : externalMedia,
    [externalMedia, usingExternalMedia, resolvedCoverArt],
  );

  const effectiveIsPlaying = usingExternalMedia
    ? Boolean(externalMedia?.isPlaying)
    : isPlaying;

  const usingExternalMediaRef = useRef<boolean>(usingExternalMedia);
  usingExternalMediaRef.current = usingExternalMedia;

  const emitElapsed = useCallback(() => {
    for (const listener of elapsedListenersRef.current) {
      try {
        listener();
      } catch {
        // ignore subscriber errors
      }
    }
  }, []);

  const updateLocalElapsed = useCallback(
    (nextSec: number) => {
      if (localElapsedRef.current === nextSec) return;
      localElapsedRef.current = nextSec;
      if (!usingExternalMediaRef.current) {
        emitElapsed();
      }
    },
    [emitElapsed],
  );

  useEffect(()=>{
    if(!getNativeBridge()?.getNativeMusicState)return;
    const sync=()=>{
      let state:ReturnType<typeof parseNativeMusicState>;
      try{state=parseNativeMusicState(getNativeBridge()?.getNativeMusicState?.());}catch{return;}
      if(!state)return;
      const pending=expectedNativeRef.current;
      if(pending&&state.id!==pending.id&&Date.now()<pending.until)return;
      expectedNativeRef.current=null;
      nativeStateRef.current=state;
      if(sourceRef.current==='bluetooth'||sourceRef.current==='fm'){
        if(state.playing)commandNativeMusic('stop');
        return;
      }
      if(!state.id)return;
      const list=tracksRef.current, index=list.findIndex(t=>t.id===state.id);
      if(index<0)return;
      // A stopped native engine cannot take over an explicitly chosen web track.
      if(!state.armed)return;
      audioElRef.current?.pause();
      setTrackIndex(index);
      if(state.track){
        setActiveSource(state.track.source==='usb'?'usb':'local');
        const metadata=state.track,old=list[index];
        if(old.title!==metadata.title||old.artist!==metadata.artist||old.album!==metadata.album||old.durationSec!==metadata.durationSec||old.coverArtUrl!==metadata.coverArtUrl||old.genre!==metadata.genre||old.lyrics!==metadata.lyrics){
          setTracks(prev=>prev.map(t=>t.id===metadata.id?metadata:t));
        }
      }
      setIsPlaying(state.playing);
      updateLocalElapsed(state.positionSec);
      // SAF position is checkpointed by the native player, even with a suspended WebView.
    };
    window.addEventListener('moondrive:music-player',sync);
    const unsub=subscribeHostForeground(active=>{if(active)sync();});
    sync();
    return()=>{unsub();window.removeEventListener('moondrive:music-player',sync);};
  },[updateLocalElapsed]);
  useEffect(()=>{
    if(!nativeLocal||!foreground)return;
    const tick=()=>{
      try{
        const state=readNativeMusicProgress();
        if(state?.id===localTrack?.id){updateLocalElapsed(state.positionSec);setIsPlaying(state.playing);}
      }catch{/* optional bridge */}
    };
    const saved=pendingResumeRef.current;
    if(saved?.id===localTrack?.id && !nativeStateRef.current?.armed)updateLocalElapsed(saved.seconds);
    tick();
    const id=window.setInterval(tick,1000);
    return()=>window.clearInterval(id);
  },[nativeLocal,foreground,localTrack?.id,updateLocalElapsed]);
  const selectNative=useCallback((track:MediaTrack,play:boolean,position=0)=>{
    audioElRef.current?.pause();
    if(!commandNativeMusic('select',track.id,position,play)){setIsPlaying(false);return false;}
    expectedNativeRef.current={id:track.id,until:Date.now()+5000};
    setIsPlaying(false);
    updateLocalElapsed(position);
    if(pendingResumeRef.current?.id===track.id)pendingResumeRef.current=null;
    return true;
  },[updateLocalElapsed]);

  const updateExternalElapsed = useCallback(
    (nextSec: number) => {
      if (externalElapsedRef.current === nextSec) return;
      externalElapsedRef.current = nextSec;
      if (usingExternalMediaRef.current) {
        emitElapsed();
      }
    },
    [emitElapsed],
  );

  useEffect(() => {
    emitElapsed();
  }, [usingExternalMedia, emitElapsed]);

  const getElapsedSec = useCallback(
    () => (usingExternalMediaRef.current ? externalElapsedRef.current : localElapsedRef.current),
    [],
  );

  const subscribeElapsed = useCallback((listener: () => void) => {
    elapsedListenersRef.current.add(listener);
    return () => {
      elapsedListenersRef.current.delete(listener);
    };
  }, []);

  const normalizedSpeedVol = useMemo(
    () =>
      normalizeSpeedVolumeSettings({
        speedVolumeComp: audioSettings.speedVolumeComp,
        speedVolumeMinSpeedKmh: audioSettings.speedVolumeMinSpeedKmh,
        speedVolumeMaxBoost: audioSettings.speedVolumeMaxBoost,
        speedVolumeSource: audioSettings.speedVolumeSource,
      }),
    [
      audioSettings.speedVolumeComp,
      audioSettings.speedVolumeMinSpeedKmh,
      audioSettings.speedVolumeMaxBoost,
      audioSettings.speedVolumeSource,
    ],
  );

  const speedResolution = useMemo<{
    speedKmh: number | null;
    activeSource: ResolvedSpeedVolumeSource;
  }>(() => {
    if (speedInputs) {
      return resolveSpeedForVolume({
        sourceMode: normalizedSpeedVol.sourceMode,
        obdSpeedKmh: speedInputs.obdSpeedKmh ?? null,
        gpsSpeedKmh: speedInputs.gpsSpeedKmh ?? null,
      });
    }
    const valid =
      typeof speedKmh === 'number' && Number.isFinite(speedKmh) && speedKmh >= 0
        ? speedKmh <= 2
          ? 0
          : speedKmh
        : null;
    return {
      speedKmh: valid,
      activeSource: valid !== null ? 'GPS' : null,
    };
  }, [
    speedInputs?.obdSpeedKmh,
    speedInputs?.gpsSpeedKmh,
    speedKmh,
    normalizedSpeedVol.sourceMode,
  ]);

  const speedVolumeStateRef = useRef<SpeedVolumeState>(createInitialSpeedVolumeState());
  const [speedVolumeSnapshot, setSpeedVolumeSnapshot] = useState<{
    effectiveVolume: number;
    appliedBoost: number;
    targetBoost: number;
    settled: boolean;
  }>(() => {
    const initial = stepSpeedVolume(speedVolumeStateRef.current, {
      enabled: normalizedSpeedVol.enabled,
      baseVolume: audioSettings.volume,
      rawSpeedKmh: speedResolution.speedKmh,
      minSpeedKmh: normalizedSpeedVol.minSpeedKmh,
      maxBoost: normalizedSpeedVol.maxBoost,
      nowMs: Date.now(),
    });
    speedVolumeStateRef.current = initial.nextState;
    return {
      effectiveVolume: initial.effectiveVolume,
      appliedBoost: initial.appliedBoost,
      targetBoost: initial.targetBoost,
      settled: initial.settled,
    };
  });

  const speedVolumeInputRef = useRef({
    enabled: normalizedSpeedVol.enabled,
    baseVolume: audioSettings.volume,
    rawSpeedKmh: speedResolution.speedKmh,
    minSpeedKmh: normalizedSpeedVol.minSpeedKmh,
    maxBoost: normalizedSpeedVol.maxBoost,
  });
  speedVolumeInputRef.current = {
    enabled: normalizedSpeedVol.enabled,
    baseVolume: audioSettings.volume,
    rawSpeedKmh: speedResolution.speedKmh,
    minSpeedKmh: normalizedSpeedVol.minSpeedKmh,
    maxBoost: normalizedSpeedVol.maxBoost,
  };

  useEffect(() => {
    const runStep = () => {
      const inp = speedVolumeInputRef.current;
      const res = stepSpeedVolume(speedVolumeStateRef.current, {
        ...inp,
        nowMs: Date.now(),
      });
      speedVolumeStateRef.current = res.nextState;
      setSpeedVolumeSnapshot((prev) =>
        prev.effectiveVolume === res.effectiveVolume &&
        prev.appliedBoost === res.appliedBoost &&
        prev.targetBoost === res.targetBoost &&
        prev.settled === res.settled
          ? prev
          : {
              effectiveVolume: res.effectiveVolume,
              appliedBoost: res.appliedBoost,
              targetBoost: res.targetBoost,
              settled: res.settled,
            },
      );
      return res.settled;
    };

    const settledNow = runStep();
    if (
      settledNow ||
      !normalizedSpeedVol.enabled ||
      audioSettings.volume <= 0
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      if (runStep()) {
        window.clearInterval(timer);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [
    audioSettings.volume,
    normalizedSpeedVol.enabled,
    normalizedSpeedVol.minSpeedKmh,
    normalizedSpeedVol.maxBoost,
    speedResolution.speedKmh,
  ]);

  const effectiveVolume = speedVolumeSnapshot.effectiveVolume;

  const fmSkipDirtyRef = useRef<boolean>(true);

  useEffect(() => {
    safeLocalStorageSet(FM_PRESETS_KEY, JSON.stringify(fmPresets), 'FM_PRESETS_SAVE_ERROR');
    try {
      localStorage.removeItem(LEGACY_FM_PRESETS_KEY);
    } catch {
      // ignore
    }
    if (fmSkipDirtyRef.current) {
      fmSkipDirtyRef.current = false;
      return;
    }
    notifyExtraStoreDirty();
  }, [fmPresets]);

  useEffect(() => {
    const onBackupRestored = () => {
      fmSkipDirtyRef.current = true;
      setFmPresets(loadFmPresets());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  // Listen to Android MediaSession bridge events
  useEffect(() => {
    if (!interceptExternalMedia) {
      prevExternalMediaRef.current = null;
      lastExternalSeekRef.current = null;
      if (externalSeekTimerRef.current !== null) {
        window.clearTimeout(externalSeekTimerRef.current);
        externalSeekTimerRef.current = null;
      }
      setExternalMedia(null);
      updateExternalElapsed(0);
      return;
    }

    const applySession = (session: ExternalMediaSessionState | null) => {
      if (!session || !session.active) {
        prevExternalMediaRef.current = null;
        lastExternalSeekRef.current = null;
        setExternalMedia(null);
        updateExternalElapsed(0);
        return;
      }
      const prev = prevExternalMediaRef.current;
      const trackChanged =
        prev?.packageName !== session.packageName ||
        prev?.title !== session.title ||
        prev?.artist !== session.artist;
      if(session.isPlaying&&!prev?.isPlaying&&nativeStateRef.current?.playing)commandNativeMusic('pause');
      prevExternalMediaRef.current = session;
      setExternalMedia(session);

      const cleanTitle = session.title?.trim() ?? '';
      const cleanApp = session.appName?.trim() ?? '';
      const isRealTrack = cleanTitle.length > 0 && cleanTitle !== cleanApp;
      if (isRealTrack && (trackChanged || !prev)) {
        const cleanArtist = session.artist?.trim() || cleanApp || 'Android MediaSession';
        const key = `${session.packageName || 'ext'}::${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
        const entry: ExternalMediaHistoryItem = {
          key,
          packageName: session.packageName,
          appName: session.appName,
          title: cleanTitle,
          artist: cleanArtist,
          album: session.album?.trim() || undefined,
          durationSec:
            typeof session.durationSec === 'number' && session.durationSec > 0
              ? session.durationSec
              : undefined,
          playedAt: Date.now(),
        };
        setExternalMediaHistory((prevList) => {
          const head = prevList[0];
          if (
            head &&
            head.key === entry.key &&
            (head.durationSec ?? 0) === (entry.durationSec ?? 0)
          ) {
            return prevList;
          }
          const next = [entry, ...prevList.filter((item) => item.key !== entry.key)].slice(
            0,
            MAX_EXTERNAL_HISTORY,
          );
          safeLocalStorageSet(EXTERNAL_MEDIA_HISTORY_KEY, JSON.stringify(next));
          return next;
        });
      }

      if (trackChanged) {
        lastExternalSeekRef.current = null;
        pendingExternalSeekSecRef.current = null;
        if (externalSeekTimerRef.current !== null) {
          window.clearTimeout(externalSeekTimerRef.current);
          externalSeekTimerRef.current = null;
        }
      }

      if (typeof session.positionSec === 'number' && Number.isFinite(session.positionSec)) {
        const nextPos = Math.max(0, Math.floor(session.positionSec));
        const recentSeek = lastExternalSeekRef.current;
        if (!trackChanged && recentSeek && Date.now() - recentSeek.at < 1500) {
          if (Math.abs(nextPos - recentSeek.targetSec) <= 3) {
            lastExternalSeekRef.current = null;
            updateExternalElapsed(nextPos);
          }
        } else {
          lastExternalSeekRef.current = null;
          updateExternalElapsed(nextPos);
        }
      } else if (trackChanged) {
        updateExternalElapsed(0);
      }
    };

    const refreshSession = (active: boolean) => {
      if (!active) return;
      try {
        const initial = parseBridgePayload<ExternalMediaSessionState>(
          getNativeBridge()?.getExternalMediaState?.(),
        );
        if (initial) applySession(initial);
      } catch { /* An optional old bridge may not implement this method. */ }
    };

    const onMediaEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<ExternalMediaSessionState>).detail;
      if (detail && typeof detail === 'object') {
        applySession(detail);
      }
    };
    const unsubscribeMedia = subscribeNativeEvent('media', onMediaEvent);
    const unsubscribeForeground = subscribeHostForeground(refreshSession);
    return () => { unsubscribeMedia(); unsubscribeForeground(); };
  }, [interceptExternalMedia, updateExternalElapsed]);

  // Smooth local progress ticker for active external Android MediaSession
  useEffect(() => {
    if (!foreground || !usingExternalMedia || !externalMedia?.isPlaying) return;
    const dur = externalMedia.durationSec ?? 0;
    const id = window.setInterval(() => {
      const prev = externalElapsedRef.current;
      const next = dur > 0 && prev >= dur ? dur : prev + 1;
      updateExternalElapsed(next);
    }, 1000);
    return () => window.clearInterval(id);
  }, [foreground, usingExternalMedia, externalMedia?.isPlaying, externalMedia?.durationSec, updateExternalElapsed]);

  const graphParamsRef = useRef({
    eqBands: audioSettings.eqBands,
    balanceX: audioSettings.balanceX,
    effectiveVolume,
  });
  graphParamsRef.current = {
    eqBands: audioSettings.eqBands,
    balanceX: audioSettings.balanceX,
    effectiveVolume,
  };

  const trackIndexRef = useRef<number>(trackIndex);
  trackIndexRef.current = trackIndex;
  const shuffleRef = useRef<boolean>(shuffle);
  shuffleRef.current = shuffle;
  const repeatRef = useRef<boolean>(repeat);
  repeatRef.current = repeat;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const ensureAudioGraph = useCallback(() => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      audioElRef.current = el;
    }
    const el = audioElRef.current;

    if (!audioCtxRef.current) {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        audioCtxRef.current = ctx;

        const params = graphParamsRef.current;
        const srcNode = ctx.createMediaElementSource(el);
        const filters = EQ_FREQUENCIES.map((hz, i) => {
          const bq = ctx.createBiquadFilter();
          bq.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
          bq.frequency.value = hz;
          bq.Q.value = 1.0;
          bq.gain.value = params.eqBands[i] ?? 0;
          return bq;
        });

        for (let i = 0; i < filters.length - 1; i++) {
          filters[i].connect(filters[i + 1]);
        }

        const panner = ctx.createStereoPanner();
        panner.pan.value = params.balanceX / 10;

        const gain = ctx.createGain();
        gain.gain.value = params.effectiveVolume / 100;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -85;
        analyser.maxDecibels = -15;

        srcNode.connect(filters[0]);
        filters[filters.length - 1].connect(panner);
        panner.connect(analyser);
        analyser.connect(gain);
        gain.connect(ctx.destination);

        filtersRef.current = filters;
        pannerRef.current = panner;
        masterGainRef.current = gain;
        analyserRef.current = analyser;
      } catch {
        // Fallback: HTMLAudioElement plays directly without Web Audio DSP graph
      }
    }

    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  }, []);

  // Apply volume (with smooth ducking), EQ, and balance updates to real audio graph
  useEffect(() => {
    const safeDuck = Number.isFinite(duckingFactor) ? Math.min(1, Math.max(0, duckingFactor)) : 1;
    const outputGain = (effectiveVolume / 100) * safeDuck;
    const rampTime = safeDuck < 0.99 ? 0.08 : 0.22;
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        outputGain,
        audioCtxRef.current.currentTime,
        rampTime,
      );
    } else if (audioElRef.current) {
      audioElRef.current.volume = outputGain;
    }

    if (pannerRef.current && audioCtxRef.current) {
      pannerRef.current.pan.setTargetAtTime(
        audioSettings.balanceX / 10,
        audioCtxRef.current.currentTime,
        0.04,
      );
    }

    filtersRef.current.forEach((filter, idx) => {
      if (audioCtxRef.current) {
        filter.gain.setTargetAtTime(
          audioSettings.eqBands[idx] ?? 0,
          audioCtxRef.current.currentTime,
          0.04,
        );
      }
    });
  }, [effectiveVolume, duckingFactor, audioSettings.eqBands, audioSettings.balanceX]);

  useEffect(()=>{
    const gain=(effectiveVolume/100)*(Number.isFinite(duckingFactor)?Math.min(1,Math.max(0,duckingFactor)):1);
    try{getNativeBridge()?.configureNativeMusic?.(gain,audioSettings.balanceX/10,JSON.stringify(audioSettings.eqBands),repeat,shuffle);}catch{/* old bridge */}
  },[effectiveVolume,duckingFactor,audioSettings.balanceX,audioSettings.eqBands,repeat,shuffle]);

  // Initialize HTMLAudioElement events once
  useEffect(() => {
    const el = audioElRef.current ?? new Audio();
    audioElRef.current = el;

    const onTimeUpdate = () => {
      updateLocalElapsed(Math.floor(el.currentTime));
      const track=tracksRef.current[trackIndexRef.current];
      if(track?.url===el.src&&Date.now()-lastMediaSaveRef.current>=5000){
        lastMediaSaveRef.current=Date.now();
        saveMediaResume(track.id,el.currentTime,track.source);
      }
    };
    const onLoadedMetadata = () => {
      const dur = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      const curIdx = trackIndexRef.current;
      const currentTrack=tracksRef.current[curIdx];
      if(currentTrack?.url===el.src&&pendingResumeRef.current?.id===currentTrack.id&&dur>0){
        const position=Math.min(Math.max(0,dur-1),pendingResumeRef.current.seconds);
        pendingResumeRef.current=null;
        try{el.currentTime=position;updateLocalElapsed(position);}catch{/* older WebView */}
      }
      if (dur > 0) {
        setTracks((prev) =>
          prev.map((t, idx) => (idx === curIdx ? { ...t, durationSec: dur } : t)),
        );
      }
    };
    const onEnded = () => {
      const list = tracksRef.current;
      if (list.length === 0) {
        setIsPlaying(false);
        return;
      }
      if (!repeatRef.current && !shuffleRef.current && trackIndexRef.current===list.length-1) {setIsPlaying(false);return;}
      if (repeatRef.current && list.length === 1) {
        el.currentTime = 0;
        void el.play();
        return;
      }
      const nextIdx = shuffleRef.current
        ? Math.floor(Math.random() * list.length)
        : (trackIndexRef.current + 1) % list.length;
      if(isNativeMusic(list[nextIdx])) selectNative(list[nextIdx],true);
      setTrackIndex(nextIdx);
      updateLocalElapsed(0);
    };

    const checkpoint=()=>{
      const track=tracksRef.current[trackIndexRef.current];
      if(track?.url===el.src)saveMediaResume(track.id,el.currentTime,track.source);
    };
    const onError=()=>{
      const track=tracksRef.current[trackIndexRef.current];
      if(!track?.url||track.url!==el.src)return;
      el.pause();setIsPlaying(false);
      recordAppError({level:'warn',source:'app',code:'LOCAL_AUDIO_ERROR',message:'Local audio unavailable or unsupported'});
    };
    el.addEventListener('error',onError);
    el.addEventListener('pause',checkpoint);
    window.addEventListener('pagehide',checkpoint);
    const unsub=subscribeHostForeground(active=>{if(!active)checkpoint();});
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('ended', onEnded);

    return () => {
      checkpoint();
      unsub();
      window.removeEventListener('pagehide',checkpoint);
      el.removeEventListener('error',onError);
      el.removeEventListener('pause',checkpoint);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('ended', onEnded);
    };
  }, [updateLocalElapsed,selectNative]);

  // Load localTrack URL into HTMLAudioElement when track changes
  const localTrackUrl = localTrack?.url ?? null;
  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;
    if(nativeLocal){el.pause();el.removeAttribute('src');return;}
    // During a renderer reload the native catalogue arrives asynchronously. Do not stop
    // an existing native session before the selected track has been restored.
    if(!localTrack && nativeStateRef.current?.armed)return;
    if(nativeStateRef.current?.armed||expectedNativeRef.current){expectedNativeRef.current={id:'',until:Date.now()+5000};commandNativeMusic('stop');nativeStateRef.current=null;}
    if (!localTrackUrl) {
      el.pause();
      el.removeAttribute('src');
      updateLocalElapsed(0);
      setIsPlaying(false);
      return;
    }

    if (el.src !== localTrackUrl) {
      el.src = localTrackUrl;
      el.load();
      updateLocalElapsed(0);
      if (isPlayingRef.current) {
        ensureAudioGraph();
        void el.play().catch(() => setIsPlaying(false));
      }
    }
  }, [localTrackUrl, nativeLocal, ensureAudioGraph, updateLocalElapsed]);

  // Update browser MediaSession metadata only when track identity fields change
  const localTrackId = localTrack?.id ?? null;
  const localTrackTitle = localTrack?.title ?? '';
  const localTrackArtist = localTrack?.artist ?? '';
  const localTrackAlbum = localTrack?.album ?? '';
  useEffect(() => {
    if (!localTrackId || nativeLocal) return;
    if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: localTrackTitle,
          artist: localTrackArtist,
          album: localTrackAlbum,
        });
      } catch {
        // Ignore MediaMetadata errors on older Android WebViews
      }
    }
  }, [localTrackId, localTrackTitle, localTrackArtist, localTrackAlbum,nativeLocal]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      tracksRef.current.forEach((t) => {
        if (t.url) URL.revokeObjectURL(t.url);
      });
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const addAudioFiles = useCallback(
    (fileList: FileList | File[], source: MediaSource = 'local') => {
      const seen=new Set(tracksRef.current.map(t=>t.id));
      const files = Array.from(fileList).filter((f) => {
        if(!(f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(f.name)))return false;
        const id=mediaFileId(f,source);
        if(seen.has(id))return false;
        seen.add(id);return true;
      });
      if (files.length === 0) return;

      const added: MediaTrack[] = files.map((file) => {
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        const parts = cleanName.split(' - ');
        return {
          id: mediaFileId(file,source),
          title: parts.length > 1 ? parts.slice(1).join(' - ') : cleanName,
          artist: parts.length > 1 ? parts[0] : source === 'usb' ? t('USB накопитель') : t('Локальный файл'),
          album: file.type || 'Audio',
          durationSec: 0,
          source,
          url: URL.createObjectURL(file),
          coverTint: '#18181B',
        };
      });

      for(let i=0;i<added.length;i++)void queueMediaImport(added[i],files[i]);
      setTracks((prev) => {
        const next = [...prev, ...added];
        if (prev.length === 0 && added.length > 0) {
          setTrackIndex(0);
        }
        return next;
      });
    },
    [],
  );

  const sendNativeSeek = useCallback((positionSec: number) => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      if (typeof bridge.mediaSeek === 'function') {
        bridge.mediaSeek(positionSec);
      } else if (typeof bridge.mediaControl === 'function') {
        bridge.mediaControl('seek', positionSec);
      }
    } catch (err) {
      recordAppError({
        level: 'error',
        source: 'bridge',
        code: 'MEDIA_SEEK_INVOKE_ERROR',
        message: err instanceof Error ? err.message : t('Ошибка перемотки внешнего плеера'),
      });
    }
  }, []);

  const dispatchExternalSeek = useCallback(
    (positionSec: number) => {
      const nowMs = Date.now();
      const elapsedSinceLast = nowMs - lastExternalSeekSentAtRef.current;
      pendingExternalSeekSecRef.current = positionSec;

      if (elapsedSinceLast >= 160) {
        if (externalSeekTimerRef.current !== null) {
          window.clearTimeout(externalSeekTimerRef.current);
          externalSeekTimerRef.current = null;
        }
        lastExternalSeekSentAtRef.current = nowMs;
        pendingExternalSeekSecRef.current = null;
        sendNativeSeek(positionSec);
        return;
      }

      if (externalSeekTimerRef.current === null) {
        const waitMs = Math.max(40, 160 - elapsedSinceLast);
        externalSeekTimerRef.current = window.setTimeout(() => {
          externalSeekTimerRef.current = null;
          const pending = pendingExternalSeekSecRef.current;
          if (pending !== null) {
            pendingExternalSeekSecRef.current = null;
            lastExternalSeekSentAtRef.current = Date.now();
            sendNativeSeek(pending);
          }
        }, waitMs);
      }
    },
    [sendNativeSeek],
  );

  useEffect(() => {
    return () => {
      if (externalSeekTimerRef.current !== null) {
        window.clearTimeout(externalSeekTimerRef.current);
        externalSeekTimerRef.current = null;
      }
    };
  }, []);

  const invokeMediaControl = useCallback(
    (action: NativeMediaControlAction, positionSec = 0) => {
      if (action === 'seek') {
        sendNativeSeek(positionSec);
        return;
      }
      const bridge = getNativeBridge();
      if (typeof bridge?.mediaControl !== 'function') return;
      try {
        bridge.mediaControl(action, positionSec);
      } catch (err) {
        recordAppError({
          level: 'error',
          source: 'bridge',
          code: 'MEDIA_CONTROL_INVOKE_ERROR',
          message: err instanceof Error ? err.message : t('Ошибка управления медиаплеером ({})', action),
        });
      }
    },
    [sendNativeSeek],
  );

  const seekTo = useCallback(
    (sec: number) => {
      const safeRaw = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0;
      const dur = currentTrack?.durationSec ?? 0;
      const targetSec = dur > 0 ? Math.min(dur, safeRaw) : safeRaw;

      if (usingExternalMedia) {
        updateExternalElapsed(targetSec);
        lastExternalSeekRef.current = { targetSec, at: Date.now() };
        dispatchExternalSeek(targetSec);
        return;
      }
      updateLocalElapsed(targetSec);
      if(nativeLocal){
        if(localTrack&&nativeStateRef.current?.id===localTrack.id)commandNativeMusic('seek',localTrack.id,targetSec);
        else if(localTrack)selectNative(localTrack,false,targetSec);
        return;
      }
      if (audioElRef.current && Number.isFinite(targetSec)) {
        try {
          if (audioElRef.current.readyState > 0) {
            audioElRef.current.currentTime = targetSec;
          }
        } catch {
          // Ignore InvalidStateError when media metadata is not ready yet
        }
      }
    },
    [
      usingExternalMedia,
      currentTrack?.durationSec,
      dispatchExternalSeek,
      updateExternalElapsed,
      updateLocalElapsed,nativeLocal,localTrack,selectNative,
    ],
  );

  const togglePlay = useCallback(() => {
    pausedBySleepRef.current = false; sleepTrackRef.current = null;
    if (canControlExternalMedia) {
      const action: NativeMediaControlAction = usingExternalMedia
        ? externalMedia?.isPlaying
          ? 'pause'
          : 'play'
        : 'toggle';
      invokeMediaControl(action, 0);
      return;
    }

    if(nativeLocal&&localTrack){
      if(expectedNativeRef.current?.id===localTrack.id){commandNativeMusic('pause',localTrack.id);return;}
      if(nativeStateRef.current?.id===localTrack.id&&nativeStateRef.current.armed){
        commandNativeMusic(isPlaying?'pause':'play',localTrack.id);
      }else{
        const saved=pendingResumeRef.current;
        selectNative(localTrack,true,saved?.id===localTrack.id?saved.seconds:0);
      }
      return;
    }
    const el = audioElRef.current;
    if (!localTrack?.url || !el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      ensureAudioGraph();
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [
    canControlExternalMedia,
    usingExternalMedia,
    externalMedia?.isPlaying,
    invokeMediaControl,
    localTrack,nativeLocal,selectNative,
    ensureAudioGraph,
    isPlaying,
  ]);

  const nextTrack = useCallback(() => {
    pausedBySleepRef.current = false; sleepTrackRef.current = null;
    if (canControlExternalMedia) {
      invokeMediaControl('next', 0);
      return;
    }
    if (tracks.length === 0) return;
    const selected=trackIndexRef.current;
    if(isNativeMusic(tracks[selected])&&nativeStateRef.current?.armed&&nativeStateRef.current.id===tracks[selected].id&&commandNativeMusic('next',tracks[selected].id,0,isPlayingRef.current))return;
    const next=shuffle&&tracks.length>1?(selected+1+Math.floor(Math.random()*(tracks.length-1)))%tracks.length:(selected+1)%tracks.length;
    if(isNativeMusic(tracks[next]))selectNative(tracks[next],isPlayingRef.current);
    setTrackIndex(next);
    updateLocalElapsed(0);
  }, [canControlExternalMedia, invokeMediaControl, shuffle, tracks, updateLocalElapsed,selectNative]);

  const prevTrack = useCallback(() => {
    pausedBySleepRef.current = false; sleepTrackRef.current = null;
    if (canControlExternalMedia) {
      invokeMediaControl('prev', 0);
      return;
    }
    if (tracks.length === 0) return;
    const selected=trackIndexRef.current;
    if(isNativeMusic(tracks[selected])&&nativeStateRef.current?.armed&&nativeStateRef.current.id===tracks[selected].id&&commandNativeMusic('prev',tracks[selected].id,0,isPlayingRef.current))return;
    const next=(selected-1+tracks.length)%tracks.length;
    if(isNativeMusic(tracks[next]))selectNative(tracks[next],isPlayingRef.current);
    setTrackIndex(next);
    updateLocalElapsed(0);
  }, [canControlExternalMedia, invokeMediaControl, tracks, updateLocalElapsed,selectNative]);

  const pauseForSleep = useCallback((): boolean => {
    pausedBySleepRef.current = false;
    sleepTrackRef.current = null;
    if (canControlExternalMedia) {
      // Automotive Core owns native sessions, avoiding duplicate pause/play commands.
      if (getNativeBridge()?.getAutomotiveCore) return false;
      if (usingExternalMedia && externalMedia?.isPlaying) {
        pausedBySleepRef.current = true;
        invokeMediaControl('pause', 0);
        return true;
      }
      return false;
    }
    if(isNativeMusic(tracksRef.current[trackIndexRef.current]))return false;
    const el = audioElRef.current;
    if (isPlayingRef.current && el) {
      el.pause();
      setIsPlaying(false);
      pausedBySleepRef.current = true;
      sleepTrackRef.current = tracksRef.current[trackIndexRef.current]?.url ?? null;
      return true;
    }
    return false;
  }, [canControlExternalMedia, usingExternalMedia, externalMedia?.isPlaying, invokeMediaControl]);

  const resumeAfterWake = useCallback((): boolean => {
    if (!pausedBySleepRef.current) return false;
    pausedBySleepRef.current = false;
    const sleepTrack = sleepTrackRef.current;
    sleepTrackRef.current = null;
    if (canControlExternalMedia) {
      if (getNativeBridge()?.getAutomotiveCore || sleepTrack !== null) return false;
      invokeMediaControl('play', 0);
      return true;
    }
    const el = audioElRef.current;
    const target = tracksRef.current[trackIndexRef.current];
    if (target?.url && target.url === sleepTrack && el) {
      ensureAudioGraph();
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      return true;
    }
    return false;
  }, [canControlExternalMedia, ensureAudioGraph, invokeMediaControl]);

  // Explicit source switch restores its own last track paused, never auto-plays.
  const switchSource=useCallback((source:MediaSource)=>{
    if(sourceRef.current===source)return;
    const list=tracksRef.current,current=list[trackIndexRef.current],el=audioElRef.current;
    if(current&&(sourceRef.current==='local'||sourceRef.current==='usb')){
      if(current.url&&el?.src===current.url)saveMediaResume(current.id,el.currentTime,current.source);
      else if(isNativeMusic(current))saveMediaResume(current.id,localElapsedRef.current,current.source);
    }
    el?.pause();setIsPlaying(false);isPlayingRef.current=false;
    if(nativeStateRef.current?.armed||expectedNativeRef.current){
      expectedNativeRef.current={id:'',until:Date.now()+5000};commandNativeMusic('stop');nativeStateRef.current=null;
    }
    sourceRef.current=source;setActiveSource(source);
    if(source!=='usb'&&source!=='local')return;
    let native:ReturnType<typeof readNativeMusicResume>=null;
    try{native=readNativeMusicResume(source);}catch{/* old bridge */}
    const web=readMediaResume(source),saved=native&&(!web||native.at>=web.at)?native:web;
    const idx=saved?list.findIndex(t=>t.id===saved.id&&t.source===source):-1;
    const next=idx>=0?idx:list.findIndex(t=>t.source===source);
    setTrackIndex(next);pendingResumeRef.current=idx>=0?saved:null;
    const target=list[next],position=idx>=0?saved?.seconds??0:0;
    updateLocalElapsed(position);
    if(isNativeMusic(target))selectNative(target,false,position);
    else if(target?.url&&el?.src===target.url&&position>0)try{el.currentTime=position;pendingResumeRef.current=null;}catch{/* wait for metadata */}
  },[selectNative,updateLocalElapsed]);

  const selectTrack = useCallback(
    (index: number) => {
      const target = tracks[index];
      if (!target) return;
      pendingResumeRef.current=null;
      setActiveSource(target.source==='usb'?'usb':'local');
      if(isNativeMusic(target)){
        setTrackIndex(index);
        selectNative(target,true);
        return;
      }
      if(nativeStateRef.current?.armed||expectedNativeRef.current){expectedNativeRef.current={id:'',until:Date.now()+5000};commandNativeMusic('stop');nativeStateRef.current=null;}
      const isSameIndex = index === trackIndexRef.current;
      setTrackIndex(index);
      updateLocalElapsed(0);
      ensureAudioGraph();
      setIsPlaying(true);

      const el = audioElRef.current;
      if (isSameIndex && el && target.url) {
        if (el.src !== target.url) {
          el.src = target.url;
          el.load();
        } else {
          try {
            if (el.readyState > 0) el.currentTime = 0;
          } catch {
            // Ignore InvalidStateError when metadata is not ready yet
          }
        }
        void el.play().catch(() => setIsPlaying(false));
      }
    },
    [ensureAudioGraph, tracks, updateLocalElapsed,selectNative],
  );

  const toggleLike = useCallback((id: string) => {
    setLikedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const setFmFrequency = useCallback((freq: string) => {
    setFmFrequencyState(freq);
    getNativeBridge()?.setFmFrequency?.(freq);
  }, []);

  const saveFmPreset = useCallback((freq: string, name?: string) => {
    setFmPresets((prev) => {
      const filtered = prev.filter((p) => p.freq !== freq);
      return [{ freq, name: name?.trim() || `FM ${freq}` }, ...filtered].slice(0, 6);
    });
  }, []);

  const removeFmPreset = useCallback((freq: string) => {
    setFmPresets((prev) => prev.filter((p) => p.freq !== freq));
  }, []);

  const nativeSpectrumRef=useRef({at:0,raw:''});
  const readNativeSpectrum=useCallback((target:Uint8Array<ArrayBuffer>,wave:boolean)=>{
    if(!isNativeMusic(tracksRef.current[trackIndexRef.current])||sourceRef.current==='bluetooth'||sourceRef.current==='fm'||usingExternalMediaRef.current)return false;
    try{
      const now=Date.now();
      if(now-nativeSpectrumRef.current.at>=100){nativeSpectrumRef.current={at:now,raw:getNativeBridge()?.getNativeMusicSpectrum?.()??''};}
      const raw=nativeSpectrumRef.current.raw.split(':')[wave?1:0];
      if(!raw||raw.length>4096)return false;
      const values=atob(raw);
      for(let i=0;i<target.length;i++){const index=wave?Math.min(values.length-1,Math.floor(i*values.length/target.length)):i;target[i]=index<values.length?values.charCodeAt(index):0;}
      return true;
    }catch{return false;}
  },[]);
  const readSpectrum = useCallback((target: Uint8Array<ArrayBuffer>) => {
    if(isNativeMusic(tracksRef.current[trackIndexRef.current])&&!usingExternalMediaRef.current)return readNativeSpectrum(target,false);
    const analyser = analyserRef.current;
    if (!analyser) return false;
    analyser.getByteFrequencyData(target);
    return true;
  }, [readNativeSpectrum]);

  const readWaveform = useCallback((target: Uint8Array<ArrayBuffer>) => {
    if(isNativeMusic(tracksRef.current[trackIndexRef.current])&&!usingExternalMediaRef.current)return readNativeSpectrum(target,true);
    const analyser = analyserRef.current;
    if (!analyser) return false;
    analyser.getByteTimeDomainData(target);
    return true;
  }, [readNativeSpectrum]);

  const skipToExternalQueueItem = useCallback(
    (queueId: number) => {
      if (!Number.isSafeInteger(queueId) || queueId < 0) return;
      invokeMediaControl('skipToQueueItem', queueId);
    },
    [invokeMediaControl],
  );

  const clearExternalMediaHistory = useCallback(() => {
    setExternalMediaHistory([]);
    safeLocalStorageSet(EXTERNAL_MEDIA_HISTORY_KEY, '[]');
  }, []);

  return {
    tracks,
    currentTrack,
    trackIndex,
    isPlaying: effectiveIsPlaying,
    getElapsedSec,
    subscribeElapsed,
    externalMedia: resolvedExternalMedia,
    externalMediaHistory,
    skipToExternalQueueItem,
    clearExternalMediaHistory,
    usingExternalMedia,
    setElapsedSec: seekTo,
    shuffle,
    setShuffle,
    repeat,
    setRepeat,
    likedIds,
    toggleLike,
    activeSource,
    setActiveSource: switchSource,
    fmFrequency,
    setFmFrequency,
    fmPresets,
    saveFmPreset,
    removeFmPreset,
    effectiveVolume,
    speedVolumeBoost: speedVolumeSnapshot.appliedBoost,
    speedVolumeTargetBoost: speedVolumeSnapshot.targetBoost,
    speedVolumeActiveSource: speedResolution.activeSource,
    speedVolumeSpeedKmh: speedResolution.speedKmh,
    togglePlay,
    nextTrack,
    prevTrack,
    pauseForSleep,
    resumeAfterWake,
    selectTrack,
    addAudioFiles,
    readSpectrum,
    readWaveform,
    eqLabels: EQ_FREQ_LABELS,
  };
}
