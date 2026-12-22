import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  ArrowUp,
  Ban,
  CheckCircle2,
  Hand,
  Music,
  Sun,
  Volume2,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../../data/defaults';
import type {
  HorizontalSwipeAction,
  LauncherSettings,
  SwipeGesturesSettings,
  SwipeSensitivity,
  SwipeZoneSplit,
  VerticalSwipeAction,
} from '../../../types/launcher';
import { t, useLang } from '../../../utils/i18n';
import {
  classifySwipeLock,
  computeVolumeDeltaStep,
  resolveTrackSwipeDirection,
  resolveVerticalSwipeAction,
  sensitivityToPxPerPercent,
  type SwipeAxisLock,
} from '../../../utils/swipeGestures';
import { ToggleCard } from './secondary/ToggleCard';

interface GesturesTabProps {
  settings: LauncherSettings;
  onUpdateSettings: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

const FALLBACK_GESTURES: SwipeGesturesSettings = DEFAULT_SETTINGS.swipeGestures ?? {
  enabled: true,
  leftZoneAction: 'brightness',
  rightZoneAction: 'volume',
  horizontalAction: 'track',
  zoneSplit: 'half',
  sensitivity: 'medium',
  invertVertical: false,
  showHud: true,
};

function getVerticalActionMeta(action: VerticalSwipeAction) {
  switch (action) {
    case 'brightness':
      return {
        label: t('Яркость'),
        icon: Sun,
        zoneBg: 'bg-amber-500/14 text-amber-600 dark:text-amber-300',
        activeCardBg: 'bg-amber-500/14 text-amber-700 dark:text-amber-200',
      };
    case 'volume':
      return {
        label: t('Громкость'),
        icon: Volume2,
        zoneBg: 'bg-sky-500/14 text-sky-600 dark:text-sky-300',
        activeCardBg: 'bg-sky-500/14 text-sky-700 dark:text-sky-200',
      };
    case 'none':
    default:
      return {
        label: t('Откл.'),
        icon: Ban,
        zoneBg: 'bg-zinc-200/70 dark:bg-white/[0.05] text-zinc-500 dark:text-zinc-400',
        activeCardBg: 'bg-zinc-200/90 dark:bg-white/[0.12] text-zinc-900 dark:text-zinc-100',
      };
  }
}

export const GesturesTab: React.FC<GesturesTabProps> = ({ settings, onUpdateSettings }) => {
  useLang();

  const gestures: SwipeGesturesSettings = {
    ...FALLBACK_GESTURES,
    ...settings.swipeGestures,
    enabled: settings.swipeGestures?.enabled ?? settings.audioSettings.swipeGesturesEnabled ?? true,
  };

  const patchGestures = (patch: Partial<SwipeGesturesSettings>) => {
    onUpdateSettings((prev) => {
      const current: SwipeGesturesSettings = {
        ...FALLBACK_GESTURES,
        ...prev.swipeGestures,
        enabled: prev.swipeGestures?.enabled ?? prev.audioSettings.swipeGesturesEnabled ?? true,
      };
      const next: SwipeGesturesSettings = { ...current, ...patch };
      return {
        ...prev,
        swipeGestures: next,
        audioSettings: {
          ...prev.audioSettings,
          swipeGesturesEnabled: next.enabled,
        },
      };
    });
  };

  const swapZones = () => {
    patchGestures({
      leftZoneAction: gestures.rightZoneAction,
      rightZoneAction: gestures.leftZoneAction,
    });
  };

  // Interactive test pad (marked data-gesture-ignore so global swipe handler ignores drags inside)
  const padRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastY: number;
    startTime: number;
    lock: SwipeAxisLock | null;
    action: VerticalSwipeAction;
    accumDy: number;
    accumDelta: number;
  } | null>(null);
  const [padFeedback, setPadFeedback] = useState<string | null>(null);
  const [padActiveZone, setPadActiveZone] = useState<'left' | 'right' | 'center' | 'horiz' | null>(
    null,
  );

  const handlePadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gestures.enabled || !padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const action = resolveVerticalSwipeAction(e.clientX, rect, gestures);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      startTime: performance.now(),
      lock: null,
      action,
      accumDy: 0,
      accumDelta: 0,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (gestures.zoneSplit === 'thirds' && ratio >= 0.3 && ratio <= 0.7) {
      setPadActiveZone('center');
    } else {
      setPadActiveZone(ratio < 0.5 ? 'left' : 'right');
    }
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.lock) {
      const nextLock = classifySwipeLock(
        dx,
        dy,
        gestures.horizontalAction === 'track',
        st.action !== 'none',
      );
      if (!nextLock) return;
      st.lock = nextLock;
      st.lastY = e.clientY;
      st.accumDy = 0;
    }

    if (st.lock === 'horizontal') {
      setPadActiveZone('horiz');
      setPadFeedback(dx < 0 ? t('Предыдущий трек') : t('Следующий трек'));
      return;
    }

    if (st.lock === 'vertical' && st.action !== 'none') {
      const deltaY = e.clientY - st.lastY;
      st.lastY = e.clientY;
      st.accumDy += deltaY;
      const { stepDelta, remainderPx } = computeVolumeDeltaStep(
        st.accumDy,
        sensitivityToPxPerPercent(gestures.sensitivity),
        gestures.invertVertical,
      );
      st.accumDy = remainderPx;
      if (stepDelta !== 0) {
        st.accumDelta += stepDelta;
        const sign = st.accumDelta > 0 ? '+' : '';
        const actionName = st.action === 'brightness' ? t('Яркость') : t('Громкость');
        setPadFeedback(`${actionName} ${sign}${st.accumDelta}%`);
      }
    }
  };

  const handlePadPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (st.lock === 'horizontal') {
      const dir = resolveTrackSwipeDirection(
        e.clientX - st.startX,
        performance.now() - st.startTime,
      );
      if (dir === 'next') setPadFeedback(t('Следующий трек'));
      else if (dir === 'prev') setPadFeedback(t('Предыдущий трек'));
    }
    dragRef.current = null;
    setPadActiveZone(null);
  };

  const leftMeta = getVerticalActionMeta(gestures.leftZoneAction);
  const rightMeta = getVerticalActionMeta(gestures.rightZoneAction);
  const LeftIcon = leftMeta.icon;
  const RightIcon = rightMeta.icon;

  const verticalActions: VerticalSwipeAction[] = ['brightness', 'volume', 'none'];
  const horizontalOptions: { id: HorizontalSwipeAction; label: string }[] = [
    { id: 'track', label: t('Переключать треки') },
    { id: 'none', label: t('Откл.') },
  ];
  const splitOptions: { id: SwipeZoneSplit; label: string; hint: string }[] = [
    { id: 'half', label: t('Пополам'), hint: '50 / 50' },
    { id: 'thirds', label: t('По краям'), hint: '30 / 40 / 30' },
  ];
  const sensitivityOptions: { id: SwipeSensitivity; label: string; hint: string }[] = [
    { id: 'low', label: t('Низкая'), hint: t('Точнее') },
    { id: 'medium', label: t('Средняя'), hint: t('Баланс') },
    { id: 'high', label: t('Высокая'), hint: t('Быстрее') },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t('Жесты')}
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
          {t('Настройка зон экрана, направления и чувствительности свайпов для яркости и громкости')}
        </p>
      </div>

      <ToggleCard
        label={t('Жесты свайпа по экрану')}
        hint={t('Включает регулировку яркости, громкости и переключение треков свайпами по свободным областям экрана')}
        checked={gestures.enabled}
        onChange={(v) => patchGestures({ enabled: v })}
      />

      {/* Interactive Screen Zone Diagram / Live Test Pad */}
      <div className={`space-y-2 ${!gestures.enabled ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Карта зон и проверка жеста')}
          </span>
          {padFeedback && (
            <span className="text-xs font-mono-tabular font-semibold text-emerald-600 dark:text-emerald-400">
              {padFeedback}
            </span>
          )}
        </div>

        <div
          ref={padRef}
          data-gesture-ignore="true"
          role="region"
          aria-label={t('Интерактивная зона проверки жестов')}
          onPointerDown={handlePadPointerDown}
          onPointerMove={handlePadPointerMove}
          onPointerUp={handlePadPointerEnd}
          onPointerCancel={handlePadPointerEnd}
          className="relative h-36 sm:h-40 rounded-2xl bg-zinc-100/80 dark:bg-[#191C22] p-2 flex flex-col gap-2 select-none touch-none overflow-hidden cursor-ns-resize"
        >
          <div className="flex-1 min-h-0 flex gap-2">
            {/* Left zone */}
            <div
              className={`rounded-xl flex flex-col items-center justify-center gap-1 p-2 car-transition ${
                gestures.zoneSplit === 'thirds' ? 'w-[30%]' : 'flex-1'
              } ${leftMeta.zoneBg} ${padActiveZone === 'left' ? 'ring-2 ring-[var(--accent-color)]/60' : ''}`}
            >
              <div className="flex items-center gap-1 text-[10px] opacity-75">
                {gestures.invertVertical ? (
                  <>
                    <ArrowDown className="w-3 h-3" />
                    <span>+</span>
                    <ArrowUp className="w-3 h-3 ml-1" />
                    <span>−</span>
                  </>
                ) : (
                  <>
                    <ArrowUp className="w-3 h-3" />
                    <span>+</span>
                    <ArrowDown className="w-3 h-3 ml-1" />
                    <span>−</span>
                  </>
                )}
              </div>
              <LeftIcon className="w-5 h-5" />
              <span className="text-xs font-semibold truncate max-w-full">{leftMeta.label}</span>
              <span className="text-[10px] font-mono-tabular opacity-70">
                {gestures.zoneSplit === 'thirds' ? '30%' : '50%'}
              </span>
            </div>

            {/* Optional center safe zone */}
            {gestures.zoneSplit === 'thirds' && (
              <div
                className={`w-[40%] rounded-xl bg-zinc-200/50 dark:bg-white/[0.03] flex flex-col items-center justify-center gap-1 p-2 text-zinc-500 dark:text-zinc-400 car-transition ${
                  padActiveZone === 'center' ? 'ring-2 ring-zinc-400/40' : ''
                }`}
              >
                <Hand className="w-4 h-4 opacity-70" />
                <span className="text-[11px] font-medium text-center leading-tight">
                  {t('Свободная зона')}
                </span>
                <span className="text-[10px] font-mono-tabular opacity-65">40%</span>
              </div>
            )}

            {/* Right zone */}
            <div
              className={`rounded-xl flex flex-col items-center justify-center gap-1 p-2 car-transition ${
                gestures.zoneSplit === 'thirds' ? 'w-[30%]' : 'flex-1'
              } ${rightMeta.zoneBg} ${padActiveZone === 'right' ? 'ring-2 ring-[var(--accent-color)]/60' : ''}`}
            >
              <div className="flex items-center gap-1 text-[10px] opacity-75">
                {gestures.invertVertical ? (
                  <>
                    <ArrowDown className="w-3 h-3" />
                    <span>+</span>
                    <ArrowUp className="w-3 h-3 ml-1" />
                    <span>−</span>
                  </>
                ) : (
                  <>
                    <ArrowUp className="w-3 h-3" />
                    <span>+</span>
                    <ArrowDown className="w-3 h-3 ml-1" />
                    <span>−</span>
                  </>
                )}
              </div>
              <RightIcon className="w-5 h-5" />
              <span className="text-xs font-semibold truncate max-w-full">{rightMeta.label}</span>
              <span className="text-[10px] font-mono-tabular opacity-70">
                {gestures.zoneSplit === 'thirds' ? '30%' : '50%'}
              </span>
            </div>
          </div>

          {/* Horizontal swipe hint bar */}
          <div
            className={`h-7 rounded-lg px-3 flex items-center justify-between text-[11px] font-medium car-transition ${
              gestures.horizontalAction === 'track'
                ? 'bg-zinc-200/75 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200'
                : 'bg-zinc-200/40 dark:bg-white/[0.02] text-zinc-400 dark:text-zinc-500'
            } ${padActiveZone === 'horiz' ? 'ring-2 ring-[var(--accent-color)]/60' : ''}`}
          >
            <span className="inline-flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" />
              <span>{t('Пред.')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 truncate px-2">
              <Music className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {gestures.horizontalAction === 'track'
                  ? t('Свайп влево / вправо — треки')
                  : t('Горизонтальный свайп отключён')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span>{t('След.')}</span>
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>

      {/* Left & Right Zone Pickers + Swap Button */}
      <div className={`space-y-4 ${!gestures.enabled ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Назначение вертикальных зон')}
          </span>
          <button
            type="button"
            onClick={swapZones}
            className="min-h-[34px] px-3 rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200/80 dark:hover:bg-white/[0.12] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer car-transition"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Поменять местами')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {/* Left Zone */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t('Левая зона (вверх / вниз)')}
            </div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Левая зона (вверх / вниз)')}>
              {verticalActions.map((action) => {
                const active = gestures.leftZoneAction === action;
                const meta = getVerticalActionMeta(action);
                const Icon = meta.icon;
                return (
                  <button
                    key={action}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => patchGestures({ leftZoneAction: action })}
                    className={`min-h-[56px] px-2.5 py-2 rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer car-transition relative ${
                      active
                        ? meta.activeCardBg
                        : 'bg-zinc-50/80 dark:bg-[#333742]/55 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#333742]'
                    }`}
                  >
                    {active && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 absolute top-1.5 right-1.5" />
                    )}
                    <Icon className="w-4 h-4" />
                    <span className="truncate max-w-full">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Zone */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {t('Правая зона (вверх / вниз)')}
            </div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Правая зона (вверх / вниз)')}>
              {verticalActions.map((action) => {
                const active = gestures.rightZoneAction === action;
                const meta = getVerticalActionMeta(action);
                const Icon = meta.icon;
                return (
                  <button
                    key={action}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => patchGestures({ rightZoneAction: action })}
                    className={`min-h-[56px] px-2.5 py-2 rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer car-transition relative ${
                      active
                        ? meta.activeCardBg
                        : 'bg-zinc-50/80 dark:bg-[#333742]/55 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#333742]'
                    }`}
                  >
                    {active && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 absolute top-1.5 right-1.5" />
                    )}
                    <Icon className="w-4 h-4" />
                    <span className="truncate max-w-full">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Zone split */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Разделение экрана')}
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Разделение экрана')}>
            {splitOptions.map((opt) => {
              const active = gestures.zoneSplit === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => patchGestures({ zoneSplit: opt.id })}
                  className={`min-h-[52px] px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer car-transition ${
                    active
                      ? 'bg-zinc-50 dark:bg-[#333742] text-zinc-900 dark:text-white'
                      : 'bg-zinc-50/60 dark:bg-[#333742]/45 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#333742]/80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{opt.label}</div>
                    <div className="text-[11px] font-mono-tabular opacity-70">{opt.hint}</div>
                  </div>
                  {active && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sensitivity */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Чувствительность свайпа')}
          </div>
          <div
            className="grid grid-cols-3 gap-2"
            role="radiogroup"
            aria-label={t('Чувствительность свайпа')}
          >
            {sensitivityOptions.map((opt) => {
              const active = gestures.sensitivity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => patchGestures({ sensitivity: opt.id })}
                  className={`min-h-[52px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer car-transition ${
                    active
                      ? 'bg-zinc-50 dark:bg-[#333742] text-zinc-900 dark:text-white'
                      : 'bg-zinc-50/60 dark:bg-[#333742]/45 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#333742]/80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{opt.label}</div>
                    <div className="text-[11px] opacity-70 truncate">{opt.hint}</div>
                  </div>
                  {active && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Horizontal swipe */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t('Свайп влево / вправо')}
          </div>
          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label={t('Свайп влево / вправо')}
          >
            {horizontalOptions.map((opt) => {
              const active = gestures.horizontalAction === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => patchGestures({ horizontalAction: opt.id })}
                  className={`min-h-[46px] px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer car-transition ${
                    active
                      ? 'bg-zinc-50 dark:bg-[#333742] text-zinc-900 dark:text-white'
                      : 'bg-zinc-50/60 dark:bg-[#333742]/45 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#333742]/80'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Extra Toggles */}
        <div className="space-y-2.5 pt-1">
          <ToggleCard
            label={t('Инвертировать свайп вверх/вниз')}
            hint={t('При включении движение вниз увеличивает значение, а вверх — уменьшает')}
            checked={gestures.invertVertical}
            onChange={(v) => patchGestures({ invertVertical: v })}
          />
          <ToggleCard
            label={t('Показывать индикатор на экране')}
            hint={t('Всплывающая карточка с уровнем яркости, громкости или названием трека во время свайпа')}
            checked={gestures.showHud}
            onChange={(v) => patchGestures({ showHud: v })}
          />
        </div>
      </div>
    </div>
  );
};
