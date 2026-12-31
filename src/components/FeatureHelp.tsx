import React, { useEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp, X } from 'lucide-react';
import { useLauncherOverlay } from './LauncherOverlayContext';
import { guides, type HelpTopic } from './helpTopics';
import { t, useLang } from '../utils/i18n';

export function FeatureHelp({ topic }: { topic: HelpTopic }) {
  useLang();
  const [open, setOpen] = useState(false);
  const { modalHostEl, dropdownsBlocked } = useLauncherOverlay();
  const uid = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [title, description, tip] = guides[topic]();
  const visible = open && !dropdownsBlocked;
  useEffect(() => {
    if (dropdownsBlocked) setOpen(false);
  }, [dropdownsBlocked]);
  useEffect(() => {
    if (!visible) return;
    const previous = trigger.current;
    const dismiss = () => setOpen(false);
    const keyboard = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === 'BrowserBack') {
        ev.preventDefault();
        ev.stopPropagation();
        dismiss();
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        const buttons = close.current?.closest('[role="dialog"]')?.querySelectorAll('button');
        if (buttons) buttons[document.activeElement === buttons[0] ? 1 : 0]?.focus();
      }
    };
    window.addEventListener('popstate', dismiss);
    window.addEventListener('keydown', keyboard, true);
    close.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('popstate', dismiss);
      window.removeEventListener('keydown', keyboard, true);
      if (history.state?.mdHelp === uid) history.back();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [visible, uid]);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        data-help={topic}
        aria-label={t('Подробнее о функции «{}»', title)}
        aria-haspopup="dialog"
        aria-expanded={visible}
        className="inline-flex items-center justify-center align-middle shrink-0 rounded-full cursor-pointer text-[var(--accent-color)] hover:bg-zinc-500/10"
        style={{ width: 44, height: 44, verticalAlign: 'middle' }}
        onClick={(e) => {
          e.stopPropagation();
          if (dropdownsBlocked || open) return;
          // WebView delegates the hardware Back button to its navigation history.
          try {
            history.pushState({ ...history.state, mdHelp: uid }, '');
          } catch {
            /* history unavailable */
          }
          setOpen(true);
        }}
      >
        <CircleHelp size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {visible &&
        createPortal(
          <div
            data-help-layer=""
            className={
              'pointer-events-auto inset-0 flex items-center justify-center bg-black/60 p-3 z-[60] ' +
              (modalHostEl ? 'absolute' : 'fixed')
            }
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={uid}
              aria-describedby={uid + '-copy'}
              className="md-card w-full max-w-lg max-h-full flex flex-col shadow-2xl overflow-hidden p-3 sm:p-5 text-zinc-900 dark:text-zinc-100 bg-white dark:bg-[#191b21] rounded-2xl"
              style={{ overflowWrap: 'anywhere' }}
            >
              <div className="flex items-center gap-2 shrink-0">
                <h3 id={uid} className="font-display text-base leading-tight font-semibold flex-1 min-w-0">
                  {title}
                </h3>
                <button
                  type="button"
                  ref={close}
                  aria-label={t('Закрыть')}
                  className="flex items-center justify-center w-11 h-11 rounded-xl shrink-0 cursor-pointer bg-zinc-100 dark:bg-zinc-800"
                  onClick={() => setOpen(false)}
                >
                  <X size={19} />
                </button>
              </div>
              <div
                id={uid + '-copy'}
                className="min-h-0 overflow-y-auto overscroll-contain car-scroll text-sm leading-relaxed space-y-3 py-3"
              >
                <p>{description}</p>
                <p className="text-zinc-600 dark:text-zinc-300">{tip}</p>
              </div>
              <button
                type="button"
                className="self-end min-h-[44px] px-6 text-sm font-semibold rounded-xl shrink-0 cursor-pointer mt-1"
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                onClick={() => setOpen(false)}
              >
                {t('Понятно')}
              </button>
            </div>
          </div>,
          modalHostEl ?? document.body,
        )}
    </>
  );
}
