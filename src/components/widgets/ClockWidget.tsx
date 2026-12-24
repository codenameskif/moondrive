import React, { useId, useState } from 'react';
import { CalendarDays, Clock, Hash } from 'lucide-react';
import type { HomeWidgetStyle, TimeFormatMode, WidgetSize } from '../../types/launcher';
import { useNow } from '../../hooks/useNow';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import { WidgetSizeButton } from './WidgetSizeButton';

export type ClockWidgetMode = 'digital' | 'analog';

const CLOCK_MODE_STORAGE_KEY = 'moondrive:clock-widget-mode';

function readStoredClockMode(): ClockWidgetMode {
 try {
 return localStorage.getItem(CLOCK_MODE_STORAGE_KEY) === 'analog' ? 'analog' : 'digital';
 } catch {
 return 'digital';
 }
}

function saveClockMode(mode: ClockWidgetMode): void {
 try {
 localStorage.setItem(CLOCK_MODE_STORAGE_KEY, mode);
 } catch {
 // Ignore storage quota or private mode failures
 }
}

function formatClockParts(
 date: Date,
 timeFormat: TimeFormatMode,
): { hh: string; mm: string; ss: string; period: string | null } {
 const hours24 = date.getHours();
 const minutes = date.getMinutes();
 const seconds = date.getSeconds();
 const use12h =
 timeFormat === '12' ||
 (timeFormat === 'auto' &&
 new Intl.DateTimeFormat(getAppLocale(), { hour: 'numeric' }).resolvedOptions().hour12 ===
 true);

 if (use12h) {
 const period = hours24 >= 12 ? 'PM' : 'AM';
 const hours12 = hours24 % 12 || 12;
 return {
 hh: String(hours12).padStart(2, '0'),
 mm: String(minutes).padStart(2, '0'),
 ss: String(seconds).padStart(2, '0'),
 period,
 };
 }

 return {
 hh: String(hours24).padStart(2, '0'),
 mm: String(minutes).padStart(2, '0'),
 ss: String(seconds).padStart(2, '0'),
 period: null,
 };
}

interface MinuteDrumProps {
 minute: number;
 reduceMotion?: boolean;
 className?: string;
}

const DRUM_OFFSETS = [-3, -2, -1, 0, 1, 2, 3] as const;

function getDrumVisuals(offset: number): { yEm: number; scale: number; opacity: number } {
 const abs = Math.abs(offset);
 const sign = offset < 0 ? -1 : offset > 0 ? 1 : 0;
 if (abs === 0) return { yEm: 0, scale: 1, opacity: 1 };
 if (abs === 1) return { yEm: sign * 0.88, scale: 0.84, opacity: 0.56 };
 if (abs === 2) return { yEm: sign * 1.56, scale: 0.7, opacity: 0.28 };
 return { yEm: sign * 2.12, scale: 0.58, opacity: 0 };
}

const MinuteDrum: React.FC<MinuteDrumProps> = ({
 minute,
 reduceMotion = false,
 className = '',
}) => {
 const [rollState, setRollState] = useState<{
 minute: number;
 tick: number;
 animate: boolean;
 }>({ minute, tick: 0, animate: false });

 if (minute !== rollState.minute) {
 const delta = (minute - rollState.minute + 60) % 60;
 setRollState({
 minute,
 tick: delta === 1 ? rollState.tick + 1 : rollState.tick,
 animate: delta === 1,
 });
 }

 const mmLabel = String(rollState.minute).padStart(2, '0');
 const transition =
 reduceMotion || !rollState.animate
 ? 'none'
 : 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1), opacity 560ms cubic-bezier(0.22, 1, 0.36, 1)';

 return (
 <span
 className={`relative inline-flex items-center justify-center h-full overflow-hidden clock-minute-mask select-none ${className}`}
 >
 <span className="sr-only">{mmLabel}</span>
 {/* Invisible width reservation so the drum never causes horizontal jitter */}
 <span
 aria-hidden="true"
 className="invisible font-display tabular-nums font-medium leading-none tracking-[-0.03em]"
 >
 00
 </span>
 <span aria-hidden="true" className="absolute inset-0">
 {DRUM_OFFSETS.map((rel) => {
 const itemKey = rollState.tick + rel;
 const offset = itemKey - rollState.tick;
 const value = ((rollState.minute + offset) % 60 + 60) % 60;
 const { yEm, scale, opacity } = getDrumVisuals(offset);

 return (
 <span
 key={itemKey}
 className="absolute inset-x-0 top-1/2 flex items-center justify-center font-display tabular-nums font-medium leading-none tracking-[-0.03em] text-zinc-900 dark:text-white will-change-transform"
 style={{
 transform: `translate3d(0, calc(-50% + ${yEm}em), 0) scale(${scale})`,
 opacity,
 transition,
 }}
 >
 {String(value).padStart(2, '0')}
 </span>
 );
 })}
 </span>
 </span>
 );
};

interface AnalogDialProps {
  date: Date;
  className?: string;
  detailed?: boolean;
}

const SECONDS_RING_R = 44.6;
const SECONDS_RING_CIRCUMFERENCE = 2 * Math.PI * SECONDS_RING_R;

const AnalogDial: React.FC<AnalogDialProps> = ({
  date,
  className = 'w-20 h-20',
  detailed = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const sheenId = `clock-sheen-${uid}`;
  const bezelId = `clock-bezel-${uid}`;

  const sec = date.getSeconds();
  const min = date.getMinutes() + sec / 60;
  const hr = (date.getHours() % 12) + min / 60;
  const dayNum = date.getDate();

  const secDeg = sec * 6;
  const minDeg = min * 6;
  const hrDeg = hr * 30;
  const secDashOffset = SECONDS_RING_CIRCUMFERENCE * (1 - sec / 60);

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <radialGradient id={sheenId} cx="38%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
        </radialGradient>
        <linearGradient id={bezelId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="45%" stopColor="#71717a" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.32" />
        </linearGradient>
      </defs>

      {/* Outer machined bezel */}
      <circle
        cx="50"
        cy="50"
        r="48.5"
        className="fill-zinc-200/90 dark:fill-[#121212]"
      />
      <circle
        cx="50"
        cy="50"
        r="48.2"
        fill="none"
        stroke={`url(#${bezelId})`}
        strokeWidth="1.2"
      />

      {/* Recessed dial face */}
      <circle
        cx="50"
        cy="50"
        r="44.8"
        className="fill-zinc-50 dark:fill-[#1A1A1A]"
      />
      <circle cx="50" cy="50" r="44.8" fill={`url(#${sheenId})`} />

      {/* Subtle inner concentric chronograph ring */}
      <circle
        cx="50"
        cy="50"
        r="34.2"
        className="fill-none stroke-zinc-300/60 dark:stroke-white/[0.06]"
        strokeWidth="0.6"
      />

      {/* Elapsed seconds progress track */}
      <circle
        cx="50"
        cy="50"
        r={SECONDS_RING_R}
        fill="none"
        className="stroke-zinc-300/50 dark:stroke-white/[0.08]"
        strokeWidth="1.3"
      />
      <circle
        cx="50"
        cy="50"
        r={SECONDS_RING_R}
        fill="none"
        style={{
          stroke: 'var(--accent-color)',
          strokeDasharray: SECONDS_RING_CIRCUMFERENCE,
          strokeDashoffset: secDashOffset,
        }}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.88"
        transform="rotate(-90 50 50)"
      />

      {/* 60-step precision chapter ring */}
      {Array.from({ length: 60 }).map((_, i) => {
        const isHour = i % 5 === 0;
        const isCardinal = i % 15 === 0;
        const isTwelve = i === 0;
        const angle = i * 6;

        if (!isHour && !detailed) return null;

        return (
          <line
            key={i}
            x1="50"
            y1={isCardinal ? '8.4' : isHour ? '9.2' : '10.2'}
            x2="50"
            y2={isCardinal ? '15.2' : isHour ? '13.6' : '12.2'}
            transform={`rotate(${angle} 50 50)`}
            stroke={isTwelve ? 'var(--accent-color)' : 'currentColor'}
            strokeWidth={isCardinal ? '2.2' : isHour ? '1.35' : '0.55'}
            strokeLinecap="round"
            className={
              isTwelve
                ? ''
                : isCardinal
                  ? 'text-zinc-900 dark:text-white'
                  : isHour
                    ? 'text-zinc-600 dark:text-zinc-300'
                    : 'text-zinc-400/75 dark:text-zinc-600/80'
            }
          />
        );
      })}

      {/* Cardinal numerals on column & fullscreen dials */}
      {detailed && (
        <g
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-zinc-800 dark:fill-zinc-100 font-display font-semibold"
          style={{ fontSize: '7.8px', letterSpacing: '-0.02em' }}
        >
          <text x="50" y="21.8">12</text>
          <text x="78.2" y="50.4">3</text>
          <text x="50" y="79.2">6</text>
          <text x="21.8" y="50.4">9</text>
        </g>
      )}

      {/* Subtle integrated day-of-month window */}
      {detailed && (
        <g>
          <rect
            x="43.5"
            y="60.5"
            width="13"
            height="9.4"
            rx="2.6"
            className="fill-zinc-200/90 dark:fill-white/[0.08]"
          />
          <text
            x="50"
            y="65.5"
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-zinc-800 dark:fill-zinc-100 font-mono-tabular font-bold"
            style={{ fontSize: '5.8px' }}
          >
            {String(dayNum).padStart(2, '0')}
          </text>
        </g>
      )}

      {/* Hour hand: soft shadow + tapered sculpted blade */}
      <g transform={`rotate(${hrDeg} 50 50)`}>
        <polygon
          points="48.5,56 47.4,49.5 49.0,26.8 50,24.8 51.0,26.8 52.6,49.5 51.5,56"
          fill="#000000"
          fillOpacity="0.22"
          transform="translate(0.5 0.9)"
        />
        <polygon
          points="48.5,56 47.4,49.5 49.0,26.8 50,24.8 51.0,26.8 52.6,49.5 51.5,56"
          className="fill-zinc-900 dark:fill-white"
        />
        <line
          x1="50"
          y1="44"
          x2="50"
          y2="29.5"
          className="stroke-zinc-100/75 dark:stroke-zinc-900/55"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      </g>

      {/* Minute hand: soft shadow + elongated tapered blade */}
      <g transform={`rotate(${minDeg} 50 50)`}>
        <polygon
          points="48.9,57 48.0,49.5 49.25,16.8 50,14.2 50.75,16.8 52.0,49.5 51.1,57"
          fill="#000000"
          fillOpacity="0.24"
          transform="translate(0.5 0.9)"
        />
        <polygon
          points="48.9,57 48.0,49.5 49.25,16.8 50,14.2 50.75,16.8 52.0,49.5 51.1,57"
          className="fill-zinc-800 dark:fill-zinc-100"
        />
        <line
          x1="50"
          y1="44"
          x2="50"
          y2="19.5"
          className="stroke-white/75 dark:stroke-zinc-900/50"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
      </g>

      {/* Seconds sweep hand with chronograph counterweight */}
      <g transform={`rotate(${secDeg} 50 50)`}>
        <line
          x1="50"
          y1="62"
          x2="50"
          y2="11.2"
          style={{ stroke: 'var(--accent-color)' }}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <circle
          cx="50"
          cy="58.5"
          r="2.1"
          className="fill-zinc-50 dark:fill-[#1A1A1A]"
          style={{ stroke: 'var(--accent-color)' }}
          strokeWidth="1.15"
        />
      </g>

      {/* Multi-layer central pinion cap */}
      <circle cx="50" cy="50" r="3.6" className="fill-zinc-900 dark:fill-[#101010]" />
      <circle cx="50" cy="50" r="2.2" style={{ fill: 'var(--accent-color)' }} />
      <circle cx="50" cy="50" r="0.85" className="fill-white" />
    </svg>
  );
};

interface ClockWidgetProps {
 size: WidgetSize;
 widgetStyle?: HomeWidgetStyle;
 timeFormat?: TimeFormatMode;
 reduceMotion?: boolean;
 onOpenCalendar?: () => void;
 onCycleSize: () => void;
}

export const ClockWidget = React.memo<ClockWidgetProps>(({
 size,
 widgetStyle = 'compact',
 timeFormat = 'auto',
 reduceMotion = false,
 onOpenCalendar,
 onCycleSize,
}) => {
 useLang();
 const clock = useNow(1000);
 const [mode, setMode] = useState<ClockWidgetMode>(readStoredClockMode);

 const isExpandedStyle = widgetStyle === 'expanded';
 const isFull = size === 'full';
 const isColumn = size === 'column';

 const locale = getAppLocale();
 const { hh, mm, ss, period } = formatClockParts(clock, timeFormat);
 const minuteNum = clock.getMinutes();
 const timeMain = `${hh}:${mm}`;

 const weekdayLong = clock.toLocaleDateString(locale, { weekday: 'long' });
 const dateLong = clock.toLocaleDateString(locale, {
 day: 'numeric',
 month: 'long',
 year: isFull ? 'numeric' : undefined,
 });
  const dateCompact = clock.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
  const tzPart =
    Intl.DateTimeFormat(locale, { timeZoneName: 'short' })
      .formatToParts(clock)
      .find((p) => p.type === 'timeZoneName')?.value ?? '';

 const handleToggleMode = () => {
 setMode((prev) => {
 const next: ClockWidgetMode = prev === 'digital' ? 'analog' : 'digital';
 saveClockMode(next);
 return next;
 });
 };

 const renderDateButton = (text: string, className: string) => {
 if (!onOpenCalendar) {
 return <p className={className}>{text}</p>;
 }
 return (
 <button
 type="button"
 onClick={onOpenCalendar}
 title={t('Открыть календарь')}
 aria-label={t('Открыть календарь')}
 className={`${className} hover:text-zinc-900 dark:hover:text-zinc-100 car-transition cursor-pointer text-left`}
 >
 {text}
 </button>
 );
 };

 const isCompactDigital = !isFull && !isColumn && mode === 'digital';

 return (
 <section
 aria-label={t('Часы')}
 className={`h-full md-card overflow-hidden flex flex-col justify-between relative ${
 isFull
 ? 'p-5 sm:p-7 gap-4'
 : isColumn
 ? isExpandedStyle
 ? 'p-4 gap-3'
 : 'p-3 gap-2'
 : isCompactDigital
 ? isExpandedStyle
 ? 'p-0 min-h-[180px] md:min-h-0'
 : 'p-0 min-h-[144px] md:min-h-0'
 : isExpandedStyle
 ? 'p-3.5 gap-2'
 : 'px-3 pt-2.5 pb-2.5 gap-1'
 }`}
 >
 {/* Header */}
 <div
 className={`flex items-center justify-between gap-2 shrink-0 min-h-[26px] ${
 isCompactDigital ? 'absolute inset-x-0 top-0 z-20 px-3 pt-2.5 pointer-events-none' : ''
 }`}
 >
 <div className="flex items-center gap-1.5 min-w-0">
 <Clock
 className={`w-3.5 h-3.5 text-[var(--accent-color)] shrink-0 ${
 isCompactDigital ? 'opacity-85' : ''
 }`}
 />
 <span
 className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
 isFull ? 'text-base sm:text-lg' : isCompactDigital ? 'text-[11px] opacity-75' : 'text-xs'
 }`}
 >
 {t('Часы')}
 </span>
 </div>

 <div className={`flex items-center gap-1 shrink-0 ${isCompactDigital ? 'pointer-events-auto' : ''}`}>
 {isFull && onOpenCalendar && (
 <button
 type="button"
 onClick={onOpenCalendar}
 title={t('Открыть календарь')}
 aria-label={t('Открыть календарь')}
 className="h-8 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] car-transition cursor-pointer"
 >
 <CalendarDays className="w-3.5 h-3.5"/>
 </button>
 )}
 <button
 type="button"
 onClick={handleToggleMode}
 title={mode === 'digital' ? t('Аналоговые') : t('Цифровые')}
 aria-label={t('Переключить вид часов')}
 aria-pressed={mode === 'analog'}
 className={`h-7 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.08] car-transition cursor-pointer ${
 isFull ? 'px-2.5 h-8 rounded-xl' : 'px-1.5'
 }`}
 >
 {mode === 'digital' ? (
 <Clock className="w-3.5 h-3.5"/>
 ) : (
 <Hash className="w-3.5 h-3.5"/>
 )}
 {isFull && (
 <span>{mode === 'digital' ? t('Аналоговые') : t('Цифровые')}</span>
 )}
 </button>
 <WidgetSizeButton size={size} onCycle={onCycleSize} />
 </div>
 </div>

 {/* Body */}
 {isFull ? (
  mode === 'analog' ? (
    <div className="flex-1 min-h-0 w-full flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-10 lg:gap-14 xl:gap-16 max-w-5xl mx-auto px-2 sm:px-6">
      <div className="relative flex items-center justify-center shrink-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-5 rounded-full opacity-[0.14] dark:opacity-[0.18] blur-2xl"
          style={{
            background: 'radial-gradient(circle, var(--accent-color) 0%, transparent 68%)',
          }}
        />
        <AnalogDial
          date={clock}
          detailed
          className="relative w-56 h-56 sm:w-72 sm:h-72 lg:w-[332px] lg:h-[332px] xl:w-[388px] xl:h-[388px] max-h-[62vh] max-w-[62vh]"
        />
      </div>

      <div className="min-w-0 flex flex-col items-center sm:items-start justify-center text-center sm:text-left gap-2.5 sm:gap-3">
        <div className="flex items-baseline justify-center sm:justify-start gap-2 leading-none">
          <span className="font-display font-semibold tabular-nums tracking-[-0.04em] text-zinc-900 dark:text-white text-6xl sm:text-7xl lg:text-[88px] xl:text-[106px] leading-[0.9]">
            {timeMain}
          </span>
          <span className="flex flex-col items-start justify-end gap-1 pb-1 shrink-0">
            {period && (
              <span className="text-xs sm:text-sm font-bold tracking-wider text-zinc-500 dark:text-zinc-400 leading-none">
                {period}
              </span>
            )}
            <span
              className="font-mono-tabular font-semibold text-2xl sm:text-3xl lg:text-4xl leading-none"
              style={{ color: 'var(--accent-color)' }}
            >
              :{ss}
            </span>
          </span>
        </div>

        <div className="flex flex-col items-center sm:items-start gap-1">
          <div className="text-sm sm:text-base font-semibold uppercase tracking-[0.16em] text-[var(--accent-color)]">
            {weekdayLong}
          </div>
          {renderDateButton(
            dateLong,
            'text-xl sm:text-2xl lg:text-3xl text-zinc-700 dark:text-zinc-200 capitalize font-medium leading-tight',
          )}
        </div>

        {tzPart && (
          <div className="mt-1 inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-zinc-100/85 dark:bg-white/[0.06] text-xs font-mono-tabular font-medium text-zinc-600 dark:text-zinc-300">
            <span>{tzPart}</span>
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3">
      <div className="flex items-center justify-center h-[260px] sm:h-[360px] xl:h-[420px] max-h-full text-[84px] sm:text-[116px] xl:text-[138px]">
        <span className="font-display tabular-nums font-medium leading-none tracking-[-0.03em] text-zinc-900 dark:text-white inline-flex items-center">
          {hh}
          <span className="inline-block pb-[0.08em] px-[0.03em] opacity-90">:</span>
        </span>
        <MinuteDrum minute={minuteNum} reduceMotion={reduceMotion} />
        <span
          className="flex flex-col items-start justify-end ml-2 shrink-0"
          style={{ height: '0.72em' }}
        >
          {period && (
            <span className="text-sm sm:text-base font-bold text-zinc-500 dark:text-zinc-400 leading-none mb-auto">
              {period}
            </span>
          )}
          <span
            className="font-mono-tabular font-semibold text-2xl sm:text-3xl xl:text-4xl leading-none"
            style={{ color: 'var(--accent-color)' }}
          >
            :{ss}
          </span>
        </span>
      </div>

      <div className="text-center">
        {renderDateButton(
          `${weekdayLong}, ${dateLong}`,
          'text-base sm:text-lg text-zinc-600 dark:text-zinc-300 capitalize font-medium',
        )}
      </div>
    </div>
  )
 ) : isColumn ? (
 <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center">
 {mode === 'analog' ? (
 <>
 <AnalogDial date={clock} detailed className="w-40 h-40 sm:w-44 sm:h-44 xl:w-48 xl:h-48"/>
 <div>
 <div className="flex items-baseline justify-center gap-1">
 <span className="font-mono-tabular font-bold text-4xl xl:text-5xl leading-none tracking-tight text-zinc-900 dark:text-zinc-100">
 {timeMain}
 </span>
 <span
 className="font-mono-tabular font-semibold text-xl leading-none"
 style={{ color: 'var(--accent-color)' }}
 >
 :{ss}
 </span>
 {period && (
 <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 ml-0.5">
 {period}
 </span>
 )}
 </div>
 {renderDateButton(
 `${weekdayLong}, ${dateLong}`,
 'text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 capitalize mt-1.5',
 )}
 </div>
 </>
 ) : (
 <>
 <div className="flex-1 min-h-0 w-full flex items-center justify-center text-[64px] sm:text-[74px] xl:text-[82px]">
 <span className="font-display tabular-nums font-medium leading-none tracking-[-0.03em] text-zinc-900 dark:text-white inline-flex items-center">
 {hh}
 <span className="inline-block pb-[0.08em] px-[0.02em] opacity-90">:</span>
 </span>
 <MinuteDrum minute={minuteNum} reduceMotion={reduceMotion} />
 <span
 className="flex flex-col items-start justify-end ml-1.5 shrink-0"
 style={{ height: '0.72em' }}
 >
 {period && (
 <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400 leading-none mb-auto">
 {period}
 </span>
 )}
 <span
 className="font-mono-tabular font-semibold text-lg sm:text-xl xl:text-2xl leading-none"
 style={{ color: 'var(--accent-color)' }}
 >
 :{ss}
 </span>
 </span>
 </div>
 {renderDateButton(
 `${weekdayLong}, ${dateLong}`,
 'text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 capitalize shrink-0 pb-1',
 )}
 </>
 )}
 </div>
 ) : mode === 'analog' ? (
 <div className="flex-1 min-h-0 flex items-center justify-center gap-3.5 px-1">
 <AnalogDial
 date={clock}
 className={isExpandedStyle ? 'w-[120px] h-[120px]' : 'w-[96px] h-[96px]'}
 />
 <div className="min-w-0 flex flex-col justify-center">
 <div className="flex items-baseline gap-1">
 <span
 className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-zinc-100 ${
 isExpandedStyle ? 'text-4xl' : 'text-2xl sm:text-3xl'
 }`}
 >
 {timeMain}
 </span>
 <span
 className="font-mono-tabular font-semibold text-sm leading-none"
 style={{ color: 'var(--accent-color)' }}
 >
 :{ss}
 </span>
 </div>
 {period && (
 <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 mt-0.5">
 {period}
 </span>
 )}
 {renderDateButton(
 dateCompact,
 'text-xs text-zinc-600 dark:text-zinc-400 capitalize truncate mt-1',
 )}
 </div>
 </div>
 ) : (
 <div className="absolute inset-0 flex items-center justify-center px-3">
 <div
 className={`h-full flex items-center leading-none ${
 isExpandedStyle
 ? 'text-[68px] xl:text-[76px]'
 : 'text-[56px] xl:text-[62px]'
 }`}
 >
 <span className="relative inline-flex items-center">
 <span className="font-display tabular-nums font-medium leading-none tracking-[-0.03em] text-zinc-900 dark:text-white inline-flex items-center">
 {hh}
 <span className="inline-block pb-[0.08em] px-[0.02em] opacity-90">:</span>
 </span>
 <span className="absolute left-0.5 top-full mt-1.5 z-20 max-w-full">
 {renderDateButton(
 dateCompact,
 `block truncate text-zinc-600 dark:text-zinc-300/80 capitalize leading-tight font-sans font-medium tracking-normal ${
 isExpandedStyle ? 'text-xs' : 'text-[10.5px]'
 }`,
 )}
 </span>
 </span>
 <MinuteDrum minute={minuteNum} reduceMotion={reduceMotion} />
 <span
 className="flex flex-col items-start justify-end ml-1 shrink-0"
 style={{ height: '0.72em' }}
 >
 {period && (
 <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 leading-none mb-auto">
 {period}
 </span>
 )}
 <span
 className={`font-mono-tabular font-semibold leading-none ${
 isExpandedStyle ? 'text-xl xl:text-2xl' : 'text-[17px] xl:text-xl'
 }`}
 style={{ color: 'var(--accent-color)' }}
 >
 :{ss}
 </span>
 </span>
 </div>
 </div>
 )}
 </section>
 );
});
