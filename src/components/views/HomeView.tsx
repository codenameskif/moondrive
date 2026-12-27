import { computeCockpitPlan, type CockpitPlacement } from '../../utils/cockpit';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FmPreset } from '../../hooks/useAudioEngine';
import type { SpeedVolumeStatus } from '../../utils/speedVolume';
import type { WeatherData } from '../../hooks/useWeather';
import {
  ActiveScreen,
  AudioSettings,
  BackgroundStyle,
  CalendarReminder,
  CanBusStatus,
  CarTelemetry,
  DockItemId,
  EcoScoreSummary,
  FatigueStatus,
  FirstAidSettings,
  GpsReading,
  HardwareModules,
  HeadUnitShortcutId,
  HeadUnitShortcutsSettings,
  HomeWidgetStyle,
  LanguageCode,
  LauncherLayout,
  MaintenanceSettings,
  MediaSource,
  MediaTrack,
  ObdAlertEvent,
  ObdDiagnosticsState,
  OsmRoadMatch,
  PinnedContactItem,
  QuickMapAppTarget,
  SafetySettings,
  TempUnit,
  TimeFormatMode,
  TpmsBridgeStatus,
  VehicleMetricKey,
  VehicleSettings,
  WidgetId,
  WidgetSize,
} from '../../types/launcher';
import type {
  ExternalMediaHistoryItem,
  ExternalMediaSessionState,
  InstalledAndroidApp,
} from '../../types/nativeBridge';
import { computeHomeGridPlan } from '../../utils/gridLayout';
import type { ScreenFormFactor } from '../../utils/screenLayout';
import { LauncherBackground } from '../LauncherBackground';
import { WidgetPickerModal } from '../modals/WidgetPickerModal';
import { AppsWidget } from '../widgets/AppsWidget';
import { CalendarWidget } from '../widgets/CalendarWidget';
import { ClockWidget } from '../widgets/ClockWidget';
import { ClockWeatherWidget } from '../widgets/ClockWeatherWidget';
import { ContactsWidget } from '../widgets/ContactsWidget';
import { DriverBriefingBanner } from '../widgets/DriverBriefingBanner';
import { EcoWidget } from '../widgets/EcoWidget';
import { EngineWarmupCardWidget } from '../widgets/EngineWarmupCardWidget';
import { HomeEcoWidget } from '../widgets/HomeEcoWidget';
import { HomeFirstAidWidget } from '../widgets/HomeFirstAidWidget';
import { MaintenanceCardWidget } from '../widgets/MaintenanceCardWidget';
import { HomeAlertsButton } from '../widgets/HomeAlertsButton';
import { MapWidget } from '../widgets/MapWidget';
import { MediaWidget } from '../widgets/MediaWidget';
import { NearestMaintenanceWidget } from '../widgets/NearestMaintenanceWidget';
import { ParkingWidget } from '../widgets/ParkingWidget';
import { SpeedTripWidget } from '../widgets/SpeedTripWidget';
import { VehicleHealthWidget } from '../widgets/VehicleHealthWidget';
import { VehicleMetricsWidget } from '../widgets/VehicleMetricsWidget';
import { VehicleTpmsWidget } from '../widgets/VehicleTpmsWidget';
import { WeatherWidget } from '../widgets/WeatherWidget';
import { Check, Replace } from 'lucide-react';
import { WIDGET_CATALOG } from '../../data/defaults';
import { collectDetectedProblems } from '../../utils/driverBriefing';
import {
  detectActiveHomeScenario,
  HOME_SCENARIOS,
  type HomeScenarioDefinition,
} from '../../utils/homeScenarios';
import { t } from '../../utils/i18n';
import type { MaintenanceModalTarget } from '../modals/NearestMaintenanceModal';

interface HomeViewProps {
  now: Date;
  layout: LauncherLayout;
  cockpitPlacements?: CockpitPlacement[];
  formFactor?: ScreenFormFactor;
  driverName: string;
  carBrandLogo?: import('../../types/launcher').CarBrandLogoId;
  vehicleName: string;
  telemetry: CarTelemetry;
  canStatus: CanBusStatus;
  tpmsStatus?: TpmsBridgeStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  gps: GpsReading;
  osmRoadInfo?: OsmRoadMatch;
  vehicleSettings: VehicleSettings;
  audioSettings: AudioSettings;
  speedVolumeStatus?: SpeedVolumeStatus;
  maintenanceSettings?: MaintenanceSettings;
  firstAidSettings?: FirstAidSettings;
  safetySettings?: SafetySettings;
  ecoSummary?: EcoScoreSummary;
  fatigueStatus?: FatigueStatus;
  onMarkRested?: () => void;
  onResetEco?: () => void;
  onOpenRoadChecklist?: () => void;
  language?: LanguageCode;
  tempUnit?: TempUnit;
  backgroundStyle?: BackgroundStyle;
  hideBackground?: boolean;
  reduceMotion: boolean;
  playLaunchAnimation?: boolean;
  onLaunchAnimationDone?: () => void;
  startupBriefingDone?: boolean;
  onStartupBriefingDone?: () => void;
  warmupWidget?: React.ReactNode;
  hideBriefingBanner?: boolean;
  tracks: MediaTrack[];
  currentTrack: MediaTrack | null;
  isPlaying: boolean;
  elapsedSec?: number;
  getElapsedSec?: () => number;
  subscribeElapsed?: (listener: () => void) => () => void;
  externalMedia?: ExternalMediaSessionState | null;
  externalMediaHistory?: ExternalMediaHistoryItem[];
  onSkipToExternalQueueItem?: (queueId: number) => void;
  onClearExternalMediaHistory?: () => void;
  usingExternalMedia?: boolean;
  activeSource: MediaSource;
  fmFrequency: string;
  fmPresets: FmPreset[];
  isLiked: boolean;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeekTrack: (sec: number) => void;
  onToggleLike: () => void;
  onSourceChange: (src: MediaSource) => void;
  onSelectTrack: (idx: number) => void;
  onAddAudioFiles: (files: FileList, source: MediaSource) => void;
  onAudioChange: (patch: Partial<AudioSettings>) => void;
  readSpectrum: (target: Uint8Array<ArrayBuffer>) => boolean;
  readWaveform: (target: Uint8Array<ArrayBuffer>) => boolean;
  onOpenFullMedia: () => void;
  onOpenFullWeather?: () => void;
  onOpenWeatherSettings?: () => void;
  onOpenVehicleView: () => void;
  onOpenTpmsView?: () => void;
  onOpenMaintenance?: () => void;
  onOpenKit?: () => void;
  onOpenMaintenanceTarget?: (target: MaintenanceModalTarget) => void;
  onOpenWarnings?: () => void;
  quickMapApp?: QuickMapAppTarget;
  androidApps?: InstalledAndroidApp[];
  isDark?: boolean;
  onNavigateScreen?: (screen: ActiveScreen) => void;
  onOpenMaps?: () => void;
  onOpenObd?: () => void;
  onOpenConnectivity?: () => void;
  onToggleTheme?: () => void;
  headUnitShortcuts?: HeadUnitShortcutsSettings;
  onLaunchShortcut?: (id: HeadUnitShortcutId) => void;
  onLaunchAndroidApp?: (pkg: string) => void;
  timeFormat?: TimeFormatMode;
  onOpenCalendar?: () => void;
  expandedWidget: WidgetId | null;
  onToggleExpandWidget: (id: WidgetId) => void;
  onReplaceWidget?: (targetId: WidgetId, nextId: WidgetId) => void;
  onReorderWidget?: (sourceId: WidgetId, targetId: WidgetId) => void;
  onApplyHomeScenario?: (scenario: HomeScenarioDefinition) => void;
  hardwareModules?: HardwareModules;
  calendarReminders?: CalendarReminder[];
  onUpdatePinnedContacts?: (next: PinnedContactItem[]) => void;
  onUpdateAppsWidgetApps?: (next: DockItemId[]) => void;
  onUpdateVehicleWidgetMetrics?: (next: VehicleMetricKey[]) => void;
}

const COL_START_CLASS: Record<1 | 2 | 3, string> = {
  1: 'md:col-start-1',
  2: 'md:col-start-2',
  3: 'md:col-start-3',
};

const ROW_START_CLASS: Record<1 | 2, string> = {
  1: 'md:row-start-1',
  2: 'md:row-start-2',
};

const COL_SPAN_CLASS: Record<1 | 2 | 3, string> = {
  1: 'md:col-span-1',
  2: 'md:col-span-2',
  3: 'md:col-span-3',
};

const ROW_SPAN_CLASS: Record<1 | 2, string> = {
  1: 'md:row-span-1',
  2: 'md:row-span-2',
};

export const HomeView = React.memo<HomeViewProps>(({
  now,
  layout,
  cockpitPlacements,
  formFactor = 'standard',
  driverName,
  carBrandLogo = 'none',
  vehicleName,
  telemetry,
  canStatus,
  obdState,
  obdEvents,
  gps,
  osmRoadInfo,
  vehicleSettings,
  audioSettings,
  speedVolumeStatus,
  maintenanceSettings,
  firstAidSettings,
  safetySettings,
  ecoSummary,
  fatigueStatus,
  onMarkRested,
  onResetEco,
  onOpenRoadChecklist,
  language = 'auto',
  tempUnit = 'c',
  backgroundStyle = 'orbit',
  hideBackground = false,
  reduceMotion,
  playLaunchAnimation = false,
  onLaunchAnimationDone,
  startupBriefingDone = false,
  onStartupBriefingDone,
  warmupWidget = null,
  hideBriefingBanner = false,
  tracks,
  currentTrack,
  isPlaying,
  elapsedSec = 0,
  getElapsedSec,
  subscribeElapsed,
  externalMedia = null,
  externalMediaHistory,
  onSkipToExternalQueueItem,
  onClearExternalMediaHistory,
  usingExternalMedia = false,
  activeSource,
  fmFrequency,
  fmPresets,
  isLiked,
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeekTrack,
  onToggleLike,
  onSourceChange,
  onSelectTrack,
  onAddAudioFiles,
  onAudioChange,
  readSpectrum,
  readWaveform,
  onOpenFullMedia,
  onOpenFullWeather,
  onOpenWeatherSettings,
  onOpenVehicleView,
  onOpenMaintenance,
  onOpenKit,
  onOpenMaintenanceTarget,
  onOpenWarnings,
  quickMapApp,
  androidApps,
  isDark = false,
  onNavigateScreen,
  onOpenMaps,
  onOpenObd,
  onOpenConnectivity,
  onToggleTheme,
  headUnitShortcuts,
  onLaunchShortcut,
  onLaunchAndroidApp,
  timeFormat = 'auto',
  onOpenCalendar,
  expandedWidget,
  onToggleExpandWidget,
  onReplaceWidget,
  onReorderWidget,
  onApplyHomeScenario,
  hardwareModules,
  calendarReminders,
  onUpdatePinnedContacts,
  onUpdateAppsWidgetApps,
  onUpdateVehicleWidgetMetrics,
}) => {
  const [animateLaunchOnMount] = useState<boolean>(() => {
    if (!playLaunchAnimation || reduceMotion) return false;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }
    return true;
  });
  const [launchSettled, setLaunchSettled] = useState<boolean>(() => !animateLaunchOnMount);

  useEffect(() => {
    if (!animateLaunchOnMount) return;
    onLaunchAnimationDone?.();
    const timer = window.setTimeout(() => {
      setLaunchSettled(true);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [animateLaunchOnMount, onLaunchAnimationDone]);

  const launchActive = animateLaunchOnMount && !launchSettled && !reduceMotion;

  const defaultPresetSize: WidgetSize =
    layout.homePreset === 'three-columns' ? 'column' : 'compact';
  const baseSizes = (Object.keys(layout.widgetSizes) as WidgetId[]).reduce(
    (acc, widgetId) => {
      const sz = layout.widgetSizes[widgetId];
      acc[widgetId] = sz === 'full' ? defaultPresetSize : sz;
      return acc;
    },
    { ...layout.widgetSizes } as Record<WidgetId, WidgetSize>,
  );
  const effectiveSizes: Record<WidgetId, WidgetSize> = expandedWidget
    ? { ...baseSizes, [expandedWidget]: 'full' }
    : baseSizes;

  const plan = cockpitPlacements ? computeCockpitPlan(cockpitPlacements, expandedWidget) : computeHomeGridPlan(layout.homeWidgets, effectiveSizes, layout.homePreset);
  const widgetStyle: HomeWidgetStyle = layout.homeWidgetStyle ?? 'compact';
  const isExpandedStyle = widgetStyle === 'expanded';
  const activeScenarioId = detectActiveHomeScenario(layout.homePreset, layout.homeWidgets);
  const detectedProblems = useMemo(
    () =>
      collectDetectedProblems({
        now,
        telemetry,
        canStatus,
        obdState,
        obdEvents,
        maintenanceSettings,
        firstAidSettings,
        safetySettings,
        fatigueStatus,
        weather,
      }),
    [
      now,
      telemetry,
      canStatus,
      obdState,
      obdEvents,
      maintenanceSettings,
      firstAidSettings,
      safetySettings,
      fatigueStatus,
      weather,
      language,
    ],
  );

  const [isEditingWidgets, setIsEditingWidgets] = useState(false);
  const [pickerTargetId, setPickerTargetId] = useState<WidgetId | null>(null);
  const [pressingWidgetId, setPressingWidgetId] = useState<WidgetId | null>(null);
  const [hoveredWidgetId, setHoveredWidgetId] = useState<WidgetId | null>(null);
  const [draggingWidgetId, setDraggingWidgetId] = useState<WidgetId | null>(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState<WidgetId | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragSlotRects, setDragSlotRects] = useState<
    Partial<Record<WidgetId, { left: number; top: number; width: number; height: number }>>
  >({});
  const [dragGridOrigin, setDragGridOrigin] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [settlingWidget, setSettlingWidget] = useState<{
    id: WidgetId;
    x: number;
    y: number;
    animate: boolean;
  } | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const settleRafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const slotElementsRef = useRef<Partial<Record<WidgetId, HTMLDivElement | null>>>({});
  const dragSessionRef = useRef<{
    id: WidgetId;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
    overId: WidgetId | null;
    gridOrigin: { left: number; top: number };
    slotRects: Partial<
      Record<WidgetId, { left: number; top: number; width: number; height: number }>
    >;
  } | null>(null);

  const clearSettlingAnimation = () => {
    if (settleRafRef.current !== null) {
      window.cancelAnimationFrame(settleRafRef.current);
      settleRafRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setSettlingWidget(null);
  };

  const startSettlingAnimation = (id: WidgetId, x: number, y: number) => {
    if (reduceMotion) return;
    if (Math.abs(x) < 1 && Math.abs(y) < 1) return;
    clearSettlingAnimation();
    setSettlingWidget({ id, x, y, animate: false });
    settleRafRef.current = window.requestAnimationFrame(() => {
      settleRafRef.current = null;
      setSettlingWidget((curr) => (curr && curr.id === id ? { ...curr, animate: true } : curr));
    });
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setSettlingWidget(null);
    }, 300);
  };

  const resetDragState = () => {
    dragSessionRef.current = null;
    setDraggingWidgetId(null);
    setDragOverWidgetId(null);
    setDragOffset({ x: 0, y: 0 });
    setDragSlotRects({});
    setDragGridOrigin({ left: 0, top: 0 });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
    setPressingWidgetId(null);
  };

  useEffect(
    () => () => {
      clearLongPressTimer();
      clearSettlingAnimation();
    },
    [],
  );

  useEffect(() => {
    if (plan.fullWidgetId || !onReplaceWidget) {
      resetDragState();
      setIsEditingWidgets(false);
    }
  }, [plan.fullWidgetId, onReplaceWidget]);

  useEffect(() => {
    if (!isEditingWidgets || pickerTargetId !== null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        resetDragState();
        suppressNextClickRef.current = false;
        setIsEditingWidgets(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditingWidgets, pickerTargetId]);

  const exitWidgetEditMode = () => {
    clearLongPressTimer();
    clearSettlingAnimation();
    resetDragState();
    setHoveredWidgetId(null);
    suppressNextClickRef.current = false;
    setIsEditingWidgets(false);
  };

  const resolveDropTargetWidgetId = (
    draggedId: WidgetId,
    clientX: number,
    clientY: number,
    snapshot?: Partial<
      Record<WidgetId, { left: number; top: number; width: number; height: number }>
    >,
  ): WidgetId | null => {
    const candidates = plan.placed.map((p) => p.id).filter((id) => id !== draggedId);
    for (const candidateId of candidates) {
      const snapped = snapshot?.[candidateId];
      const el = slotElementsRef.current[candidateId];
      const rect = snapped ?? el?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      if (
        clientX >= rect.left &&
        clientX <= rect.left + rect.width &&
        clientY >= rect.top &&
        clientY <= rect.top + rect.height
      ) {
        return candidateId;
      }
    }
    return null;
  };

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    id: WidgetId,
    size: WidgetSize,
  ) => {
    if (!onReplaceWidget || size === 'full' || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input[type="range"], [role="slider"], [data-widget-longpress-ignore="true"], [data-widget-edit-control="true"]',
      )
    ) {
      return;
    }

    if (isEditingWidgets) {
      if (plan.placed.length < 2) return;
      e.stopPropagation();
      clearSettlingAnimation();
      setHoveredWidgetId(null);
      suppressNextClickRef.current = false;
      const gridRect = gridContainerRef.current?.getBoundingClientRect();
      const gridOrigin = gridRect
        ? { left: gridRect.left, top: gridRect.top }
        : { left: 0, top: 0 };
      const slotRects: Partial<
        Record<WidgetId, { left: number; top: number; width: number; height: number }>
      > = {};
      for (const p of plan.placed) {
        const el = slotElementsRef.current[p.id];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        slotRects[p.id] = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
      dragSessionRef.current = {
        id,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        overId: null,
        gridOrigin,
        slotRects,
      };
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture
      }
      return;
    }

    clearLongPressTimer();
    suppressNextClickRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    setPressingWidgetId(id);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      setPressingWidgetId(null);
      suppressNextClickRef.current = true;
      try {
        navigator.vibrate?.(16);
      } catch {
        // Ignore unsupported vibration
      }
      setIsEditingWidgets(true);
    }, 550);
  };

  const handleWidgetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      e.stopPropagation();
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.active = true;
        suppressNextClickRef.current = true;
        setDragGridOrigin(drag.gridOrigin);
        setDragSlotRects(drag.slotRects);
        setDraggingWidgetId(drag.id);
      }
      const nextOver = resolveDropTargetWidgetId(drag.id, e.clientX, e.clientY, drag.slotRects);
      if (nextOver !== drag.overId && nextOver !== null) {
        try {
          navigator.vibrate?.(8);
        } catch {
          // Ignore unsupported vibration
        }
      }
      drag.overId = nextOver;
      setDragOverWidgetId(nextOver);
      setDragOffset({ x: dx, y: dy });
      return;
    }

    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      clearLongPressTimer();
    }
  };

  const handleWidgetPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        }
      } catch {
        // Ignore unsupported pointer capture
      }
      const wasActive = drag.active;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const targetId =
        drag.overId ??
        (wasActive
          ? resolveDropTargetWidgetId(drag.id, e.clientX, e.clientY, drag.slotRects)
          : null);
      const sourceId = drag.id;
      const sourceRect = drag.slotRects[sourceId];
      const targetRect = targetId ? drag.slotRects[targetId] : undefined;
      resetDragState();
      if (wasActive && targetId && targetId !== sourceId) {
        try {
          navigator.vibrate?.(12);
        } catch {
          // Ignore unsupported vibration
        }
        if (sourceRect && targetRect) {
          startSettlingAnimation(
            sourceId,
            sourceRect.left + dx - targetRect.left,
            sourceRect.top + dy - targetRect.top,
          );
        }
        if (onReorderWidget) {
          onReorderWidget(sourceId, targetId);
        } else if (onReplaceWidget) {
          onReplaceWidget(sourceId, targetId);
        }
      } else if (wasActive) {
        startSettlingAnimation(sourceId, dx, dy);
      }
      return;
    }
    clearLongPressTimer();
  };

  const handleWidgetPointerCancel = () => {
    if (dragSessionRef.current) {
      resetDragState();
      return;
    }
    clearLongPressTimer();
  };

  const handleWidgetClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-widget-edit-control="true"]')) {
      suppressNextClickRef.current = false;
      return;
    }
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
      return;
    }
    if (isEditingWidgets) {
      e.preventDefault();
      e.stopPropagation();
      setIsEditingWidgets(false);
    }
  };

  const handleWidgetContextMenu = (e: React.MouseEvent<HTMLDivElement>, size: WidgetSize) => {
    if (!onReplaceWidget || size === 'full') return;
    e.preventDefault();
  };

  const handleBackgroundClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditingWidgets || pickerTargetId !== null) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-widget-edit-control="true"]')) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    setIsEditingWidgets(false);
  };

  const cycleHandlers = useMemo<Record<WidgetId, () => void>>(
    () => ({
      media: () => onToggleExpandWidget('media'),
      vehicle_tpms: () => onToggleExpandWidget('vehicle_tpms'),
      clock_weather: () => onToggleExpandWidget('clock_weather'),
      speed_trip: () => onToggleExpandWidget('speed_trip'),
      apps: () => onToggleExpandWidget('apps'),
      clock: () => onToggleExpandWidget('clock'),
      weather: () => onToggleExpandWidget('weather'),
      contacts: () => onToggleExpandWidget('contacts'),
      eco: () => onToggleExpandWidget('eco'),
      vehicle_metrics: () => onToggleExpandWidget('vehicle_metrics'),
      calendar: () => onToggleExpandWidget('calendar'),
      engine_warmup: () => onToggleExpandWidget('engine_warmup'),
      maintenance: () => onToggleExpandWidget('maintenance'),
      vehicle_health: () => onToggleExpandWidget('vehicle_health'),
      map: () => onToggleExpandWidget('map'),
      parking: () => onToggleExpandWidget('parking'),
    }),
    [onToggleExpandWidget],
  );

  const renderWidget = (id: WidgetId, size: WidgetSize) => {
    const onCycleSize = cycleHandlers[id];

    switch (id) {
      case 'media':
        return (
          <MediaWidget
            size={size}
            widgetStyle={widgetStyle}
            tracks={tracks}
            track={currentTrack}
            isPlaying={isPlaying}
            elapsedSec={elapsedSec}
            getElapsedSec={getElapsedSec}
            subscribeElapsed={subscribeElapsed}
            externalMedia={externalMedia}
            externalMediaHistory={externalMediaHistory}
            onSkipToExternalQueueItem={onSkipToExternalQueueItem}
            onClearExternalMediaHistory={onClearExternalMediaHistory}
            usingExternalMedia={usingExternalMedia}
            activeSource={activeSource}
            fmFrequency={fmFrequency}
            fmPresets={fmPresets}
            audioSettings={audioSettings}
            speedVolumeStatus={speedVolumeStatus}
            isLiked={isLiked}
            reduceMotion={reduceMotion}
            onTogglePlay={onTogglePlay}
            onPrev={onPrevTrack}
            onNext={onNextTrack}
            onSeek={onSeekTrack}
            onToggleLike={onToggleLike}
            onSourceChange={onSourceChange}
            onSelectTrack={onSelectTrack}
            onAddAudioFiles={onAddAudioFiles}
            onAudioChange={onAudioChange}
            readSpectrum={readSpectrum}
            readWaveform={readWaveform}
            onOpenFullMedia={onOpenFullMedia}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_tpms':
        return (
          <VehicleTpmsWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            canStatus={canStatus}
            tpmsUnit={vehicleSettings.tpmsUnit}
            tempUnit={tempUnit}
            vehicleName={vehicleName}
            onOpenVehicleView={onOpenVehicleView}
            onCycleSize={onCycleSize}
          />
        );
      case 'clock_weather':
        return (
          <ClockWeatherWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            gps={gps}
            showMapTile={layout.showMapTile}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            tempUnit={tempUnit}
            reduceMotion={reduceMotion}
            onRefreshWeather={onRefreshWeather}
            onOpenFullWeather={onOpenFullWeather}
            onOpenWeatherSettings={onOpenWeatherSettings}
            onCycleSize={onCycleSize}
          />
        );
      case 'speed_trip':
        return (
          <SpeedTripWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            canStatus={canStatus}
            obdState={obdState}
            gps={gps}
            osmRoadInfo={osmRoadInfo}
            speedUnit={vehicleSettings.speedUnit}
            distanceUnit={vehicleSettings.distanceUnit}
            language={language}
            maintenanceSettings={maintenanceSettings}
            safetySettings={safetySettings}
            ecoSummary={ecoSummary}
            fatigueStatus={fatigueStatus}
            onMarkRested={onMarkRested}
            onCycleSize={onCycleSize}
          />
        );
      case 'apps':
        return (
          <AppsWidget
            size={size}
            widgetStyle={widgetStyle}
            reduceMotion={reduceMotion}
            quickMapApp={quickMapApp}
            widgetApps={layout.appsWidgetApps}
            pinnedAndroidApps={layout.pinnedAndroidApps}
            androidApps={androidApps}
            isDark={isDark}
            onNavigate={onNavigateScreen}
            onOpenMaps={onOpenMaps}
            onOpenObd={onOpenObd}
            onOpenKit={onOpenKit}
            onOpenVehicle={onOpenVehicleView}
            onOpenConnectivity={onOpenConnectivity}
            onToggleTheme={onToggleTheme}
            headUnitShortcuts={headUnitShortcuts}
            onLaunchShortcut={onLaunchShortcut}
            onLaunchAndroidApp={onLaunchAndroidApp}
            onChangeWidgetApps={onUpdateAppsWidgetApps}
            onCycleSize={onCycleSize}
          />
        );
      case 'clock':
        return (
          <ClockWidget
            size={size}
            widgetStyle={widgetStyle}
            timeFormat={timeFormat}
            reduceMotion={reduceMotion}
            onOpenCalendar={onOpenCalendar}
            onCycleSize={onCycleSize}
          />
        );
      case 'weather':
        return (
          <WeatherWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            gps={gps}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            tempUnit={tempUnit}
            reduceMotion={reduceMotion}
            onRefreshWeather={onRefreshWeather}
            onOpenFullWeather={onOpenFullWeather}
            onOpenWeatherSettings={onOpenWeatherSettings}
            onCycleSize={onCycleSize}
          />
        );
      case 'contacts':
        return (
          <ContactsWidget
            size={size}
            widgetStyle={widgetStyle}
            pinnedContacts={layout.pinnedContacts}
            hardwareModules={hardwareModules}
            onUpdatePinnedContacts={onUpdatePinnedContacts}
            onOpenPhone={onNavigateScreen ? () => onNavigateScreen('phone') : undefined}
            onCycleSize={onCycleSize}
          />
        );
      case 'eco':
        return (
          <EcoWidget
            size={size}
            widgetStyle={widgetStyle}
            ecoSummary={ecoSummary}
            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
            obdState={obdState}
            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
            speedUnit={vehicleSettings.speedUnit}
            reduceMotion={reduceMotion}
            onResetEco={onResetEco}
            onOpenDetails={onOpenRoadChecklist}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_metrics':
        return (
          <VehicleMetricsWidget
            size={size}
            widgetStyle={widgetStyle}
            metrics={layout.vehicleWidgetMetrics}
            telemetry={telemetry}
            obdState={obdState}
            vehicleSettings={vehicleSettings}
            maintenanceSettings={maintenanceSettings}
            safetySettings={safetySettings}
            tempUnit={tempUnit}
            language={language}
            onUpdateMetrics={onUpdateVehicleWidgetMetrics}
            onCycleSize={onCycleSize}
          />
        );
      case 'calendar':
        return (
          <CalendarWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            language={language}
            maintenanceSettings={maintenanceSettings}
            firstAidSettings={firstAidSettings}
            calendarReminders={calendarReminders}
            onOpenCalendar={onOpenCalendar}
            onCycleSize={onCycleSize}
          />
        );
      case 'engine_warmup':
        return (
          <EngineWarmupCardWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            obdState={obdState}
            tempUnit={tempUnit}
            onCycleSize={onCycleSize}
          />
        );
      case 'maintenance':
        return (
          <MaintenanceCardWidget
            size={size}
            widgetStyle={widgetStyle}
            now={now}
            telemetry={telemetry}
            maintenanceSettings={maintenanceSettings}
            firstAidSettings={firstAidSettings}
            weather={weather}
            distanceUnit={vehicleSettings.distanceUnit}
            speedUnit={vehicleSettings.speedUnit}
            language={language}
            onOpenMaintenance={onOpenMaintenance}
            onOpenTarget={onOpenMaintenanceTarget}
            onCycleSize={onCycleSize}
          />
        );
      case 'vehicle_health':
        return (
          <VehicleHealthWidget
            size={size}
            widgetStyle={widgetStyle}
            telemetry={telemetry}
            obdState={obdState}
            safetySettings={safetySettings}
            tempUnit={tempUnit}
            onOpenObd={onOpenObd}
            onCycleSize={onCycleSize}
          />
        );
      case 'map':
        return (
          <MapWidget
            size={size}
            widgetStyle={widgetStyle}
            gps={gps}
            telemetrySpeedKmh={telemetry.speedKmh}
            speedUnit={vehicleSettings.speedUnit}
            osmRoadInfo={osmRoadInfo}
            isDark={isDark}
            onOpenMaps={onOpenMaps}
            onCycleSize={onCycleSize}
          />
        );
      case 'parking':
        return (
          <ParkingWidget
            size={size}
            widgetStyle={widgetStyle}
            gps={gps}
            osmRoadInfo={osmRoadInfo}
            onOpenMaps={onOpenMaps}
            onCycleSize={onCycleSize}
          />
        );
    }
  };

  const isBottomCompactBarOnly =
    !plan.fullWidgetId &&
    !cockpitPlacements && layout.homePreset === 'bottom-row' &&
    plan.placed.length > 0 &&
    plan.placed.every((item) => item.rowStart === 2);

  const isUltrawide = formFactor === 'ultrawide';
  const isPortrait = formFactor === 'portrait';
  const hasFullWidget = Boolean(plan.fullWidgetId);

  const isBottomTwoOrOne =
    isBottomCompactBarOnly && !isPortrait && !isUltrawide && plan.placed.length < 3;

  const gridClassName = (() => {
    const gapClass = isUltrawide
      ? 'gap-2.5'
      : isExpandedStyle
        ? 'gap-2.5 lg:gap-3'
        : 'gap-2 lg:gap-2.5';
    if (cockpitPlacements) return `cockpit-live-grid ${isPortrait && !hasFullWidget ? 'cockpit-portrait-grid' : ''} ${hasFullWidget ? 'cockpit-full-grid' : ''} relative z-10 grid ${gapClass}`;
    if (isPortrait) {
      if (hasFullWidget) {
        return `relative z-10 grid grid-cols-1 h-full ${gapClass}`;
      }
      if (isBottomCompactBarOnly) {
        return `relative z-10 grid grid-cols-2 grid-rows-[minmax(0,1fr)_auto_auto] min-h-full ${gapClass}`;
      }
      return `relative z-10 grid grid-cols-2 auto-rows-min content-start min-h-full ${gapClass}`;
    }
    if (isUltrawide) {
      if (hasFullWidget) {
        return `relative z-10 grid grid-cols-1 grid-rows-1 h-full ${gapClass}`;
      }
      if (isBottomCompactBarOnly) {
        return `relative z-10 grid h-full grid-rows-[auto_minmax(160px,1fr)] ${gapClass}`;
      }
      return `relative z-10 grid h-full ${gapClass}`;
    }
    const desktopColsClass = isBottomTwoOrOne
      ? plan.placed.length === 1
        ? 'md:grid-cols-1'
        : 'md:grid-cols-2'
      : 'md:grid-cols-3';
    return `relative z-10 grid grid-cols-1 ${desktopColsClass} ${
      hasFullWidget ? 'h-full' : 'min-h-full md:h-full'
    } ${gapClass} ${
      isBottomCompactBarOnly
        ? isExpandedStyle
          ? 'md:grid-rows-[minmax(0,1fr)_204px] lg:grid-rows-[minmax(0,1fr)_224px] xl:grid-rows-[minmax(0,1fr)_240px] [@media(max-height:560px)]:md:grid-rows-[minmax(0,1fr)_172px]'
          : 'md:grid-rows-[minmax(0,1fr)_168px] lg:grid-rows-[minmax(0,1fr)_184px] xl:grid-rows-[minmax(0,1fr)_204px] [@media(max-height:560px)]:md:grid-rows-[minmax(0,1fr)_148px]'
        : 'md:grid-rows-2'
    }`;
  })();

  const ultrawideCols = Math.max(1, Math.min(4, plan.placed.length));
  const gridInlineStyle: React.CSSProperties | undefined = (() => {
    if (cockpitPlacements || !isUltrawide || hasFullWidget) return undefined;
    if (isBottomCompactBarOnly) {
      return {
        gridTemplateColumns: `repeat(${ultrawideCols}, minmax(0, 1fr))`,
      };
    }
    if (plan.placed.length <= 4) {
      return {
        gridTemplateColumns: `repeat(${ultrawideCols}, minmax(0, 1fr))`,
        gridTemplateRows: 'minmax(0, 1fr)',
      };
    }
    return {
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
    };
  })();

  const hasEcoCard = Boolean(
    layout.showHomeEco && (safetySettings?.ecoScoreEnabled ?? true) && ecoSummary,
  );

  const getItemLayoutClass = (
    item: (typeof plan.placed)[number],
    idx: number,
    total: number,
  ): string => {
    if (cockpitPlacements) return `cockpit-live-widget min-w-0 min-h-0 ${isPortrait && !hasFullWidget && (item.colSpan>1 || item.rowSpan>1) ? 'cockpit-portrait-wide' : ''}`;
    if (isPortrait) {
      if (hasFullWidget) {
        return 'col-span-1 h-full min-h-0 min-w-0';
      }
      if (item.size === 'column' || total === 1) {
        return 'col-span-2 min-h-[210px] min-w-0';
      }
      if (total === 3 && idx === 0) {
        return 'col-span-2 min-h-[216px] min-w-0';
      }
      const isOrphanLast = total > 3 && total % 2 === 1 && idx === total - 1;
      if (isOrphanLast) {
        return 'col-span-2 min-h-[188px] min-w-0';
      }
      return 'col-span-1 min-h-[184px] min-w-0';
    }
    if (isUltrawide) {
      if (hasFullWidget) {
        return 'min-h-0 min-w-0 h-full';
      }
      if (isBottomCompactBarOnly) {
        return 'row-start-2 min-h-0 min-w-0 h-full';
      }
      return 'min-h-0 min-w-0 h-full';
    }
    if (isBottomTwoOrOne) {
      return 'md:row-start-2 min-h-0 min-w-0 h-full';
    }
    return `min-h-0 min-w-0 h-full ${COL_START_CLASS[item.colStart]} ${COL_SPAN_CLASS[item.colSpan]} ${ROW_START_CLASS[item.rowStart]} ${ROW_SPAN_CLASS[item.rowSpan]}`;
  };

  const showWidgetEditControls = Boolean(isEditingWidgets && !hasFullWidget && onReplaceWidget);

  const editControlSurfaceClass =
    'bg-white/92 text-zinc-900 shadow-[0_8px_24px_rgba(0,0,0,0.2)] dark:bg-zinc-900/90 dark:text-white dark:shadow-[0_8px_24px_rgba(0,0,0,0.48)] backdrop-blur-md hover:scale-105 active:scale-95 transition-all duration-150';

  return (
    <div
      data-home-widget-style={widgetStyle}
      data-cockpit-full={hasFullWidget ? 'true' : 'false'}
      data-form-factor={formFactor}
      data-widget-edit-mode={showWidgetEditControls ? 'true' : undefined}
      data-gesture-ignore={showWidgetEditControls ? 'true' : undefined}
      onClick={handleBackgroundClick}
      className={`relative h-full overflow-y-auto overflow-x-hidden car-scroll select-none touch-pan-y ${
        isPortrait
          ? hasFullWidget
            ? 'overflow-hidden p-2.5'
            : 'p-2.5 pb-4'
          : isUltrawide
            ? 'overflow-hidden p-2.5'
            : `${hasFullWidget ? 'overflow-hidden' : 'md:overflow-hidden md:touch-none'} ${
                isExpandedStyle ? 'p-2.5 lg:p-3' : 'p-2 lg:p-2.5'
              }`
      }`}
    >
      {/* Subtle Automotive Abstract Background */}
      {!hideBackground && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 overflow-hidden select-none text-zinc-900 dark:text-zinc-100 ${
            launchActive ? 'home-bg-launch-in' : ''
          }`}
        >
          <LauncherBackground style={backgroundStyle} variant="home" />
        </div>
      )}

      {showWidgetEditControls && (
        <div
          data-widget-edit-control="true"
          className="pointer-events-auto absolute top-3 left-1/2 z-30 -translate-x-1/2 flex flex-col items-center justify-center gap-2.5 max-w-[calc(100%-24px)]"
        >
          {onApplyHomeScenario && (
            <div
              role="group"
              aria-label={t('Сценарий главного экрана')}
              className={`flex h-14 items-center gap-1 rounded-full px-1.5 ${editControlSurfaceClass}`}
            >
              {HOME_SCENARIOS.map((scenario) => {
                const active = activeScenarioId === scenario.id;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    aria-pressed={active}
                    onClick={(e) => {
                      e.stopPropagation();
                      onApplyHomeScenario(scenario);
                    }}
                    className={`h-11 px-4 rounded-full text-xs sm:text-sm font-semibold car-transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-white'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-900/10 dark:hover:bg-white/10'
                    }`}
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                        : undefined
                    }
                  >
                    {t(scenario.label)}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              exitWidgetEditMode();
            }}
            className={`flex h-14 items-center gap-2.5 rounded-full px-8 text-base font-bold cursor-pointer ${editControlSurfaceClass}`}
          >
            <Check className="h-5 w-5" strokeWidth={2.6} />
            <span>{t('Готово')}</span>
          </button>
        </div>
      )}

      {!isBottomCompactBarOnly &&
        !showWidgetEditControls &&
        !hasFullWidget &&
        detectedProblems.length > 0 && (
          <div className="pointer-events-auto absolute top-3 right-3 z-20">
            <HomeAlertsButton
              problems={detectedProblems}
              onOpenWarnings={onOpenWarnings}
              compact
            />
          </div>
        )}

      {cockpitPlacements && plan.placed.length===0 && <div className="absolute inset-0 z-20 flex items-center justify-center p-8 text-center text-sm opacity-70">{t('Рабочий стол пуст. Добавьте виджеты в редакторе.')}</div>}
      {/* Adaptive Bento Grid (Standard 3×2 / Ultrawide Panoramic / Portrait Tesla-style) */}
      <div ref={gridContainerRef} className={gridClassName} style={gridInlineStyle}>
        {draggingWidgetId && dragOverWidgetId && dragSlotRects[dragOverWidgetId] && (() => {
          const targetRect = dragSlotRects[dragOverWidgetId]!;
          return (
            <div
              aria-hidden="true"
              data-widget-target-frame={dragOverWidgetId}
              className="pointer-events-none absolute top-0 left-0 z-10 rounded-[var(--md-card-radius)] border border-zinc-900/15 bg-white/35 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_28px_rgba(0,0,0,0.08)] dark:border-white/20 dark:bg-white/[0.07] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_12px_32px_rgba(0,0,0,0.38)]"
              style={{
                width: `${targetRect.width}px`,
                height: `${targetRect.height}px`,
                transform: `translate3d(${targetRect.left - dragGridOrigin.left}px, ${targetRect.top - dragGridOrigin.top}px, 0)`,
                transition: reduceMotion
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), width 220ms cubic-bezier(0.22, 1, 0.36, 1), height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease',
              }}
            />
          );
        })()}
        {isBottomCompactBarOnly && (
          <div
            className={`${
              isPortrait
                ? `col-span-2 flex flex-col ${hideBriefingBanner ? 'justify-center' : 'justify-between'} gap-2 px-1 pt-1 pb-1 min-w-0`
                : isUltrawide
                  ? `col-span-full row-start-1 flex items-center ${hideBriefingBanner ? 'justify-end' : 'justify-between'} gap-3.5 px-2 py-1 min-w-0`
                  : `col-span-full md:row-start-1 flex flex-col ${hideBriefingBanner ? 'justify-center' : 'justify-between'} gap-2 px-1.5 sm:px-2 lg:px-2.5 pt-1 sm:pt-1.5 pb-1.5 sm:pb-2 min-w-0`
            } ${showWidgetEditControls ? 'pointer-events-none opacity-25 transition-opacity duration-200' : 'transition-opacity duration-200'}`}
          >
            {isUltrawide ? (
              <>
                {!hideBriefingBanner && (
                  <div
                    className={`min-w-0 flex-1 ${launchActive ? 'widget-launch-in' : ''}`}
                    style={launchActive ? { animationDelay: '60ms' } : undefined}
                  >
                    <DriverBriefingBanner
                      now={now}
                      driverName={driverName}
                      carBrandLogo={carBrandLogo}
                      telemetry={telemetry}
                      canStatus={canStatus}
                      obdState={obdState}
                      obdEvents={obdEvents}
                      maintenanceSettings={maintenanceSettings}
                      firstAidSettings={firstAidSettings}
                      safetySettings={safetySettings}
                      fatigueStatus={fatigueStatus}
                      weather={weather}
                      weatherLoading={weatherLoading}
                      weatherError={weatherError}
                      reduceMotion={reduceMotion}
                      startupDone={startupBriefingDone}
                      onStartupDone={onStartupBriefingDone}
                      warmupWidget={warmupWidget}
                      onRefreshWeather={onRefreshWeather}
                      onOpenWarnings={onOpenWarnings}
                    />
                  </div>
                )}
                {hasEcoCard && ecoSummary && (
                  <div
                    className={`w-[280px] xl:w-[320px] shrink-0 ${
                      launchActive ? 'widget-launch-in' : ''
                    }`}
                    style={launchActive ? { animationDelay: '85ms' } : undefined}
                  >
                    <HomeEcoWidget
                      ecoSummary={ecoSummary}
                      rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                      obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                      obdState={obdState}
                      speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                      speedUnit={vehicleSettings.speedUnit}
                      reduceMotion={reduceMotion}
                      onOpenDetails={onOpenRoadChecklist}
                    />
                  </div>
                )}
                <div
                  className={`flex flex-col items-end gap-1.5 shrink-0 ${
                    launchActive ? 'widget-launch-in' : ''
                  }`}
                  style={launchActive ? { animationDelay: '100ms' } : undefined}
                >
                  {detectedProblems.length > 0 && (
                    <HomeAlertsButton
                      problems={detectedProblems}
                      onOpenWarnings={onOpenWarnings}
                      compact
                    />
                  )}
                  <NearestMaintenanceWidget
                    now={now}
                    telemetry={telemetry}
                    maintenanceSettings={maintenanceSettings}
                    firstAidSettings={firstAidSettings}
                    distanceUnit={vehicleSettings.distanceUnit}
                    speedUnit={vehicleSettings.speedUnit}
                    language={language}
                    weather={weather}
                    onOpenMaintenance={onOpenMaintenance}
                    onOpenTarget={onOpenMaintenanceTarget}
                  />
                </div>
              </>
            ) : (
              <>
                <div
                  className={
                    isPortrait
                      ? 'flex flex-col gap-2 min-w-0'
                      : 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(240px,320px)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_372px_minmax(0,1fr)] items-center gap-2.5 sm:gap-3.5 min-w-0'
                  }
                >
                  {isPortrait ? (
                    <>
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex items-center">
                          {detectedProblems.length > 0 && (
                            <HomeAlertsButton
                              problems={detectedProblems}
                              onOpenWarnings={onOpenWarnings}
                              compact
                            />
                          )}
                        </div>
                        <div
                          className={`flex flex-col items-end gap-1 min-w-0 shrink-0 ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '90ms' } : undefined}
                        >
                          <NearestMaintenanceWidget
                            now={now}
                            telemetry={telemetry}
                            maintenanceSettings={maintenanceSettings}
                            firstAidSettings={firstAidSettings}
                            distanceUnit={vehicleSettings.distanceUnit}
                            speedUnit={vehicleSettings.speedUnit}
                            language={language}
                            weather={weather}
                            onOpenMaintenance={onOpenMaintenance}
                            onOpenTarget={onOpenMaintenanceTarget}
                          />
                          <HomeFirstAidWidget
                            now={now}
                            firstAidSettings={firstAidSettings}
                            onOpenKit={onOpenKit}
                            onOpenTarget={onOpenMaintenanceTarget}
                          />
                        </div>
                      </div>
                      {hasEcoCard && ecoSummary && (
                        <div
                          className={`w-full flex justify-center ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '65ms' } : undefined}
                        >
                          <HomeEcoWidget
                            ecoSummary={ecoSummary}
                            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                            obdState={obdState}
                            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                            speedUnit={vehicleSettings.speedUnit}
                            reduceMotion={reduceMotion}
                            onOpenDetails={onOpenRoadChecklist}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="hidden md:flex items-center justify-start min-w-0">
                        {detectedProblems.length > 0 && (
                          <HomeAlertsButton
                            problems={detectedProblems}
                            onOpenWarnings={onOpenWarnings}
                          />
                        )}
                      </div>

                      {hasEcoCard && ecoSummary ? (
                        <div
                          className={`min-w-0 w-full md:justify-self-center flex justify-center ${
                            launchActive ? 'widget-launch-in' : ''
                          }`}
                          style={launchActive ? { animationDelay: '65ms' } : undefined}
                        >
                          <HomeEcoWidget
                            ecoSummary={ecoSummary}
                            rpm={telemetry.rpm ?? obdState?.values.rpm ?? null}
                            obdConnected={canStatus.connected || Boolean(obdState?.demo)}
                            obdState={obdState}
                            speedKmh={telemetry.speedKmh ?? gps.speedKmh}
                            speedUnit={vehicleSettings.speedUnit}
                            reduceMotion={reduceMotion}
                            onOpenDetails={onOpenRoadChecklist}
                          />
                        </div>
                      ) : (
                        <div className="hidden md:block" />
                      )}

                      <div
                        className={`flex flex-col items-end gap-1 min-w-0 md:justify-self-end shrink-0 ${
                          launchActive ? 'widget-launch-in' : ''
                        }`}
                        style={launchActive ? { animationDelay: '90ms' } : undefined}
                      >
                        <NearestMaintenanceWidget
                          now={now}
                          telemetry={telemetry}
                          maintenanceSettings={maintenanceSettings}
                          firstAidSettings={firstAidSettings}
                          distanceUnit={vehicleSettings.distanceUnit}
                          speedUnit={vehicleSettings.speedUnit}
                          language={language}
                          weather={weather}
                          onOpenMaintenance={onOpenMaintenance}
                          onOpenTarget={onOpenMaintenanceTarget}
                        />
                        <HomeFirstAidWidget
                          now={now}
                          firstAidSettings={firstAidSettings}
                          onOpenKit={onOpenKit}
                          onOpenTarget={onOpenMaintenanceTarget}
                        />
                      </div>
                    </>
                  )}
                </div>
                {!hideBriefingBanner && (
                  <div
                    className={`min-w-0 ${launchActive ? 'widget-launch-in' : ''}`}
                    style={launchActive ? { animationDelay: '130ms' } : undefined}
                  >
                    <DriverBriefingBanner
                      now={now}
                      driverName={driverName}
                      carBrandLogo={carBrandLogo}
                      telemetry={telemetry}
                      canStatus={canStatus}
                      obdState={obdState}
                      obdEvents={obdEvents}
                      maintenanceSettings={maintenanceSettings}
                      firstAidSettings={firstAidSettings}
                      safetySettings={safetySettings}
                      fatigueStatus={fatigueStatus}
                      weather={weather}
                      weatherLoading={weatherLoading}
                      weatherError={weatherError}
                      reduceMotion={reduceMotion}
                      startupDone={startupBriefingDone}
                      onStartupDone={onStartupBriefingDone}
                      warmupWidget={warmupWidget}
                      onRefreshWeather={onRefreshWeather}
                      onOpenWarnings={onOpenWarnings}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {(() => {
          const baseIds = plan.placed.map((p) => p.id);
          const isAnyDragging = draggingWidgetId !== null;
          const dragPreviewOrder = [...baseIds];
          if (draggingWidgetId && dragOverWidgetId && draggingWidgetId !== dragOverWidgetId) {
            const fromIdx = dragPreviewOrder.indexOf(draggingWidgetId);
            const toIdx = dragPreviewOrder.indexOf(dragOverWidgetId);
            if (fromIdx !== -1 && toIdx !== -1) {
              const [moved] = dragPreviewOrder.splice(fromIdx, 1);
              dragPreviewOrder.splice(toIdx, 0, moved);
            }
          }

          return plan.placed.map((item, idx) => {
          const widgetTitle = t(WIDGET_CATALOG[item.id].title);
          const floatAbove = !isPortrait && (isBottomCompactBarOnly || item.rowStart === 2);
          const verticalAnchorClass = floatAbove ? 'bottom-full mb-2.5' : 'top-2.5';

          const isDraggingThis = draggingWidgetId === item.id;
          const isDropTarget = dragOverWidgetId === item.id && draggingWidgetId !== null && !isDraggingThis;
          const isHoveredInEdit = showWidgetEditControls && !isAnyDragging && hoveredWidgetId === item.id;
          const isSettlingThis = !isAnyDragging && settlingWidget?.id === item.id;
          const previewIdx = isAnyDragging && !isDraggingThis ? dragPreviewOrder.indexOf(item.id) : -1;
          const destSlotId = previewIdx !== -1 ? baseIds[previewIdx] : undefined;
          const destSlotRect = destSlotId && destSlotId !== item.id ? dragSlotRects[destSlotId] : undefined;
          const selfOriginRect = destSlotRect ? dragSlotRects[item.id] : undefined;
          const previewSwapShift =
            destSlotRect && selfOriginRect
              ? {
                  x:
                    destSlotRect.left +
                    destSlotRect.width / 2 -
                    (selfOriginRect.left + selfOriginRect.width / 2),
                  y:
                    destSlotRect.top +
                    destSlotRect.height / 2 -
                    (selfOriginRect.top + selfOriginRect.height / 2),
                }
              : null;

          return (
            <div
              key={item.id}
              ref={(el) => {
                slotElementsRef.current[item.id] = el;
              }}
              data-widget-slot={item.id}
              data-widget-dragging={isDraggingThis ? 'true' : undefined}
              data-widget-drop-target={isDropTarget ? 'true' : undefined}
              data-widget-hovered={isHoveredInEdit ? 'true' : undefined}
              data-widget-settling={isSettlingThis ? 'true' : undefined}
              data-widget-preview-swapped={previewSwapShift ? 'true' : undefined}
              onPointerDown={(e) => handleWidgetPointerDown(e, item.id, item.size)}
              onPointerEnter={() => {
                if (showWidgetEditControls && !dragSessionRef.current) {
                  setHoveredWidgetId(item.id);
                }
              }}
              onPointerMove={handleWidgetPointerMove}
              onPointerUp={handleWidgetPointerEnd}
              onPointerCancel={handleWidgetPointerCancel}
              onPointerLeave={() => {
                if (!dragSessionRef.current) clearLongPressTimer();
                setHoveredWidgetId((curr) => (curr === item.id ? null : curr));
              }}
              onClickCapture={handleWidgetClickCapture}
              onContextMenu={(e) => handleWidgetContextMenu(e, item.size)}
              className={`relative ${getItemLayoutClass(item, idx, plan.placed.length)} ${
                isDraggingThis
                  ? 'z-40 cursor-grabbing touch-none'
                  : isSettlingThis
                    ? 'z-30 cursor-grab touch-none'
                    : showWidgetEditControls
                      ? 'z-20 cursor-grab touch-none'
                      : ''
              } ${launchActive ? 'widget-launch-in' : ''} ${
                pressingWidgetId === item.id ? 'widget-longpress-active' : ''
              }`}
              style={cockpitPlacements ? {
                ...(isPortrait && !hasFullWidget ? {} : {gridColumn: `${item.colStart} / span ${item.colSpan}`, gridRow: `${item.rowStart} / span ${item.rowSpan}`}),
                ...(launchActive ? {animationDelay: `${60+idx*75}ms`} : {}),
              } :
                isDraggingThis
                  ? {
                      transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.03)`,
                      transition: 'none',
                    }
                  : isSettlingThis && settlingWidget
                    ? {
                        transform: settlingWidget.animate
                          ? 'translate3d(0px, 0px, 0px) scale(1)'
                          : `translate3d(${settlingWidget.x}px, ${settlingWidget.y}px, 0px) scale(1.03)`,
                        transition: settlingWidget.animate
                          ? 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'none',
                      }
                    : isAnyDragging
                      ? {
                          transform: previewSwapShift
                            ? `translate3d(${previewSwapShift.x}px, ${previewSwapShift.y}px, 0)`
                            : 'translate3d(0, 0, 0)',
                          transition: reduceMotion
                            ? 'none'
                            : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }
                      : launchActive
                        ? { animationDelay: `${(isBottomCompactBarOnly ? 160 : 60) + idx * 75}ms` }
                        : undefined
              }
            >
              <div
                className={`h-full w-full transition-[transform,opacity,box-shadow] duration-200 rounded-[var(--md-card-radius)] ${
                  isDraggingThis
                    ? 'shadow-[0_24px_56px_rgba(0,0,0,0.48)] ring-1 ring-zinc-900/15 dark:ring-white/25'
                    : isHoveredInEdit
                      ? 'scale-[0.99] ring-1 ring-zinc-900/20 shadow-[0_12px_30px_rgba(0,0,0,0.16)] dark:ring-white/25 dark:shadow-[0_12px_30px_rgba(0,0,0,0.4)]'
                      : isDropTarget
                        ? 'scale-[0.985] opacity-95'
                        : showWidgetEditControls
                          ? 'scale-[0.985] opacity-90'
                          : ''
                }`}
              >
                {renderWidget(item.id, item.size)}
              </div>

              {showWidgetEditControls && !isAnyDragging && (
                <div
                  data-widget-edit-control="true"
                  className={`pointer-events-auto absolute ${verticalAnchorClass} left-1/2 z-30 flex -translate-x-1/2 items-center`}
                >
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPickerTargetId(item.id);
                    }}
                    aria-label={t('Замена: {}', widgetTitle)}
                    title={t('Замена: {}', widgetTitle)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full ${editControlSurfaceClass}`}
                  >
                    <Replace className="h-6 w-6" strokeWidth={2.1} />
                  </button>
                </div>
              )}
            </div>
          );
          });
        })()}
      </div>

      <WidgetPickerModal
        open={pickerTargetId !== null}
        targetWidgetId={pickerTargetId}
        activeWidgets={plan.placed.map((p) => p.id)}
        onClose={() => {
          suppressNextClickRef.current = false;
          setPickerTargetId(null);
        }}
        onSelectWidget={(nextId) => {
          suppressNextClickRef.current = false;
          if (pickerTargetId && onReplaceWidget) {
            onReplaceWidget(pickerTargetId, nextId);
          }
          setPickerTargetId(null);
        }}
      />
    </div>
  );
});
