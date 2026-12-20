import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone, PhoneIncoming, PhoneOff, PhoneOutgoing, X } from 'lucide-react';
import type { PhoneContact } from '../types/launcher';
import type { NativePhoneCallState } from '../types/nativeBridge';
import { t, useLang } from '../utils/i18n';
import {
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  subscribeNativeEvent,
} from '../utils/nativeBridge';
import {
  getContactInitials,
  loadStoredContacts,
  normalizePhoneKey,
} from '../utils/phoneContacts';

interface IncomingCallHudProps {
  /** Suppressed when user is already looking at the full Phone view (outside Driving Screen). */
  suppressForPhoneScreen?: boolean;
}

function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const IncomingCallHud: React.FC<IncomingCallHudProps> = ({
  suppressForPhoneScreen = false,
}) => {
  useLang();
  const [callState, setCallState] = useState<NativePhoneCallState | null>(null);
  const [cachedContacts, setCachedContacts] = useState<PhoneContact[]>(() => loadStoredContacts());
  const [dismissed, setDismissed] = useState(false);
  const [activeSinceMs, setActiveSinceMs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const applyPhoneState = useCallback((next: NativePhoneCallState | null) => {
    if (!next || typeof next !== 'object') return;
    if (Array.isArray(next.contacts)) {
      setCachedContacts(next.contacts);
    }

    if (next.state === 'idle') {
      setCallState(null);
      setDismissed(false);
      setActiveSinceMs(null);
      setElapsedSec(0);
      setNotice(null);
      return;
    }

    if (next.state === 'ringing' || next.state === 'dialing' || next.state === 'active') {
      setCallState((prev) => {
        if (next.state === 'ringing' && prev?.state !== 'ringing') {
          setDismissed(false);
          setNotice(null);
        }
        return next;
      });
      if (next.state === 'active') {
        setActiveSinceMs((prev) => prev ?? Date.now());
        setNotice(null);
      } else {
        setActiveSinceMs(null);
        setElapsedSec(0);
      }
    }
  }, []);

  useEffect(() => {
    const bridge = getNativeBridge();
    const initial = parseBridgePayload<NativePhoneCallState>(bridge?.getPhoneState?.());
    if (initial) {
      applyPhoneState(initial);
    }

    const onPhoneEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativePhoneCallState>).detail;
      applyPhoneState(detail ?? null);
    };

    const unsub = subscribeNativeEvent('phone', onPhoneEvent);
    return () => {
      unsub();
    };
  }, [applyPhoneState]);

  useEffect(() => {
    if (callState?.state !== 'active' || activeSinceMs === null) return;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeSinceMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [callState?.state, activeSinceMs]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const resolvedCaller = useMemo(() => {
    if (!callState) {
      return { displayName: '', numberLine: '' };
    }
    const rawName = callState.name?.trim() || '';
    const rawNumber = callState.number?.trim() || '';

    let matchedName = rawName;
    if (!matchedName && rawNumber) {
      const key = normalizePhoneKey(rawNumber);
      const book = cachedContacts.length > 0 ? cachedContacts : loadStoredContacts();
      const found = book.find((c) => normalizePhoneKey(c.number) === key);
      if (found?.name?.trim()) {
        matchedName = found.name.trim();
      }
    }

    const displayName = matchedName || rawNumber || t('Абонент');
    const numberLine = rawNumber && rawNumber !== displayName ? rawNumber : '';
    return { displayName, numberLine };
  }, [callState, cachedContacts]);

  const handleAnswer = () => {
    const res = parseBridgeOperationResult(getNativeBridge()?.answerCall?.());
    if (res.status === 'success') {
      setNotice(null);
      setActiveSinceMs((prev) => prev ?? Date.now());
      setCallState((prev) => (prev ? { ...prev, state: 'active' } : prev));
      return;
    }
    setNotice(res.reason ?? t('Не удалось принять вызов'));
  };

  const handleEnd = () => {
    const res = parseBridgeOperationResult(getNativeBridge()?.endCall?.());
    if (res.status === 'success') {
      setCallState(null);
      setDismissed(false);
      setActiveSinceMs(null);
      setElapsedSec(0);
      setNotice(null);
      return;
    }
    setNotice(res.reason ?? t('Не удалось завершить вызов'));
  };

  if (!callState || callState.state === 'idle' || dismissed || suppressForPhoneScreen) {
    return null;
  }

  const isRinging = callState.state === 'ringing';
  const isDialing = callState.state === 'dialing';
  const isActive = callState.state === 'active';

  const statusText = isRinging
    ? t('Входящий вызов')
    : isDialing
      ? t('Набор номера...')
      : t('Разговор HFP');

  const initials = getContactInitials(resolvedCaller.displayName);
  const hasLetterInitial = initials !== '#' && !/^[0-9+]$/.test(initials);

  return (
    <div
      className="pointer-events-none fixed sm:absolute inset-x-0 top-12 sm:top-14 z-[86] flex justify-center px-3 sm:px-4"
      aria-live="assertive"
    >
      <section
        role="region"
        aria-label={statusText}
        data-gesture-ignore="true"
        className="pointer-events-auto hud-card-in w-full max-w-[560px] rounded-2xl sm:rounded-3xl bg-white/95 dark:bg-[#1E2129]/95 backdrop-blur-md shadow-2xl border border-zinc-200/80 dark:border-white/10 p-3 sm:p-4 text-zinc-900 dark:text-zinc-100 flex flex-col gap-2.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Caller Identity */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              aria-hidden="true"
              className={`w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-full shrink-0 flex items-center justify-center font-bold text-base sm:text-lg ring-1 select-none ${
                isRinging
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-500/35'
                  : 'bg-[var(--accent-color)]/15 text-[var(--accent-color)] ring-[var(--accent-color)]/35'
              }`}
            >
              {hasLetterInitial ? (
                initials
              ) : isRinging ? (
                <PhoneIncoming className="w-5 h-5" />
              ) : isDialing ? (
                <PhoneOutgoing className="w-5 h-5" />
              ) : (
                <Phone className="w-5 h-5 fill-current" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div
                className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider leading-none ${
                  isRinging
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[var(--accent-color)]'
                }`}
              >
                {isRinging ? (
                  <PhoneIncoming className="w-3.5 h-3.5 shrink-0" />
                ) : isDialing ? (
                  <PhoneOutgoing className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Phone className="w-3.5 h-3.5 fill-current shrink-0" />
                )}
                <span className="truncate">{statusText}</span>
                {isActive && (
                  <>
                    <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-500">
                      ·
                    </span>
                    <span className="font-mono-tabular text-zinc-700 dark:text-zinc-200 shrink-0">
                      {formatCallDuration(elapsedSec)}
                    </span>
                  </>
                )}
              </div>

              <div className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white truncate mt-1 leading-tight">
                {resolvedCaller.displayName}
              </div>

              {resolvedCaller.numberLine && (
                <div className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                  {resolvedCaller.numberLine}
                </div>
              )}
            </div>
          </div>

          {/* Large Touch Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {isRinging && (
              <button
                type="button"
                onClick={handleAnswer}
                className="flex-1 sm:flex-initial min-h-[48px] sm:min-h-[52px] px-4 sm:px-5 rounded-xl sm:rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.97] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer car-transition shadow-sm whitespace-nowrap"
              >
                <Phone className="w-4 h-4 fill-current shrink-0" />
                <span>{t('Ответить')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleEnd}
              aria-label={t('Завершить вызов')}
              className="flex-1 sm:flex-initial min-h-[48px] sm:min-h-[52px] px-4 sm:px-5 rounded-xl sm:rounded-2xl bg-[#B83238] hover:bg-[#A32B30] active:scale-[0.97] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer car-transition shadow-sm whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span>{isRinging ? t('Отклонить') : t('Завершить')}</span>
            </button>

            {(!isRinging || notice) && (
              <button
                type="button"
                onClick={() => setDismissed(true)}
                aria-label={t('Скрыть')}
                title={t('Скрыть')}
                className="min-w-[44px] min-h-[48px] sm:min-h-[52px] rounded-xl sm:rounded-2xl bg-zinc-100 dark:bg-[#2B2F3A] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 grid place-items-center cursor-pointer car-transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className="text-xs font-medium text-rose-600 dark:text-rose-300 px-1 truncate"
          >
            {notice}
          </div>
        )}
      </section>
    </div>
  );
};
