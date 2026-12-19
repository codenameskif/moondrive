import React, { useState } from 'react';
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

interface AnalogDialProps {
  date: Date;
  className?: string;
}

const AnalogDial: React.FC<AnalogDialProps> = ({ date, className = 'w-20 h-20' }) => {
  const sec = date.getSeconds();
  const min = date.getMinutes() + sec / 60;
  const hr = (date.getHours() % 12) + min / 60;

  const secDeg = sec * 6;
  const minDeg = min * 6;
  const hrDeg = hr * 30;

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle
        cx="50"
        cy="50"
        r="46"
        className="fill-zinc-100/80 dark:fill-[#1b1e25] stroke-zinc-300 dark:stroke-zinc-700"
        strokeWidth="2.5"
      />
      {Array.from({ length: 12 }).map((_, i) => {
        const major = i % 3 === 0;
        const angle = i * 30;
        return (
          <line
            key={i}
            x1="50"
            y1={major ? '10' : '11.5'}
            x2="50"
            y2={major ? '17.5' : '15'}
            transform={`rotate(${angle} 50 50)`}
            stroke="currentColor"
            strokeWidth={major ? '2.8' : '1.4'}
            strokeLinecap="round"
            className={major ? 'text-zinc-800 dark:text-zinc-100' : 'text-zinc-400 dark:text-zinc-600'}
          />
        );
      })}
      {/* Hour hand */}
      <line
        x1="50"
        y1="50"
        x2="50"
        y2="29"
        transform={`rotate(${hrDeg} 50 50)`}
        stroke="currentColor"
        strokeWidth="4.2"
        strokeLinecap="round"
        className="text-zinc-900 dark:text-zinc-100"
      />
      {/* Minute hand */}
      <line
        x1="50"
        y1="50"
        x2="50"
        y2="20"
        transform={`rotate(${minDeg} 50 50)`}
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        className="text-zinc-800 dark:text-zinc-200"
      />
      {/* Seconds hand */}
      <line
        x1="50"
        y1="57"
        x2="50"
        y2="16"
        transform={`rotate(${secDeg} 50 50)`}
        style={{ stroke: 'var(--accent-color)' }}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="50" cy="50" r="3.4" style={{ fill: 'var(--accent-color)' }} />
      <circle cx="50" cy="50" r="1.4" className="fill-white dark:fill-[#1b1e25]" />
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

export const ClockWidget: React.FC<ClockWidgetProps> = ({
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
  const timeMain = `${hh}:${mm}`;
  const secondsPct = (clock.getSeconds() / 60) * 100;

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
            : isExpandedStyle
              ? 'p-3.5 gap-2'
              : 'px-3 pt-2.5 pb-2.5 gap-1'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0 min-h-[26px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
          <span
            className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
              isFull ? 'text-base sm:text-lg' : 'text-xs'
            }`}
          >
            {t('Часы')}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isFull && onOpenCalendar && (
            <button
              type="button"
              onClick={onOpenCalendar}
              title={t('Открыть календарь')}
              aria-label={t('Открыть календарь')}
              className="h-8 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#333742] car-transition cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleMode}
            title={mode === 'digital' ? t('Аналоговые') : t('Цифровые')}
            aria-label={t('Переключить вид часов')}
            aria-pressed={mode === 'analog'}
            className={`h-7 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#333742] car-transition cursor-pointer ${
              isFull ? 'px-2.5 h-8 rounded-xl' : 'px-1.5'
            }`}
          >
            {mode === 'digital' ? (
              <Clock className="w-3.5 h-3.5" />
            ) : (
              <Hash className="w-3.5 h-3.5" />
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
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5">
          {mode === 'analog' ? (
            <AnalogDial date={clock} className="w-56 h-56 sm:w-64 sm:h-64" />
          ) : (
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-tabular font-bold text-7xl sm:text-8xl xl:text-9xl leading-none tracking-tight text-zinc-900 dark:text-zinc-100">
                {timeMain}
              </span>
              <div className="flex flex-col items-start">
                {period && (
                  <span className="text-sm sm:text-base font-bold text-zinc-500 dark:text-zinc-400 leading-none mb-1">
                    {period}
                  </span>
                )}
                <span
                  className="font-mono-tabular font-semibold text-3xl sm:text-4xl xl:text-5xl leading-none"
                  style={{ color: 'var(--accent-color)' }}
                >
                  :{ss}
                </span>
              </div>
            </div>
          )}

          <div className="text-center">
            {mode === 'analog' && (
              <div className="flex items-baseline justify-center gap-1.5 mb-1.5">
                <span className="font-mono-tabular font-bold text-3xl sm:text-4xl text-zinc-900 dark:text-zinc-100 leading-none">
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
            )}
            {renderDateButton(
              `${weekdayLong}, ${dateLong}`,
              'text-base sm:text-lg text-zinc-600 dark:text-zinc-300 capitalize font-medium',
            )}
          </div>
        </div>
      ) : isColumn ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4 text-center">
          <AnalogDial
            date={clock}
            className={mode === 'analog' ? 'w-36 h-36 sm:w-40 sm:h-40' : 'w-28 h-28 opacity-95'}
          />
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
        </div>
      ) : mode === 'analog' ? (
        <div className="flex-1 min-h-0 flex items-center justify-center gap-3.5 px-1">
          <AnalogDial
            date={clock}
            className={isExpandedStyle ? 'w-28 h-28' : 'w-[86px] h-[86px]'}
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
        <div className="flex-1 min-h-0 flex flex-col justify-center">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono-tabular font-bold leading-none tracking-tight text-zinc-900 dark:text-zinc-100 ${
                isExpandedStyle ? 'text-6xl' : 'text-5xl xl:text-[52px]'
              }`}
            >
              {timeMain}
            </span>
            <div className="flex flex-col items-start">
              {period && (
                <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 leading-none mb-0.5">
                  {period}
                </span>
              )}
              <span
                className={`font-mono-tabular font-semibold leading-none ${
                  isExpandedStyle ? 'text-2xl' : 'text-xl'
                }`}
                style={{ color: 'var(--accent-color)' }}
              >
                :{ss}
              </span>
            </div>
          </div>
          {renderDateButton(
            dateCompact,
            `text-zinc-600 dark:text-zinc-400 capitalize truncate mt-1 ${
              isExpandedStyle ? 'text-sm' : 'text-xs'
            }`,
          )}
        </div>
      )}

      {/* Subtle 60-second progress indicator in digital mode */}
      {mode === 'digital' && !isColumn && (
        <div
          aria-hidden="true"
          className="h-1 w-full rounded-full bg-zinc-200/80 dark:bg-zinc-700/70 overflow-hidden shrink-0"
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${secondsPct}%`,
              backgroundColor: 'var(--accent-color)',
              transition:
                reduceMotion || clock.getSeconds() === 0
                  ? 'none'
                  : 'width 400ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      )}
    </section>
  );
};
