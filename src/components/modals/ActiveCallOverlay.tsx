import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bluetooth, Mic, MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react';
import type { NativePhoneCallState } from '../../types/nativeBridge';
import { t, useLang } from '../../utils/i18n';
import { useLauncherOverlay } from '../LauncherOverlayContext';

interface ActiveCallOverlayProps {
 call: NativePhoneCallState;
 onAnswer: () => void;
 onEnd: () => void;
}

function getCallerInitials(name?: string, number?: string): string {
 const source = (name ?? '').trim();
 if (source) {
 const parts = source.split(/\s+/).filter(Boolean);
 if (parts.length >= 2) {
 return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
 }
 return source.slice(0, 2).toUpperCase();
 }
 const digits = (number ?? '').replace(/\D+/g, '');
 if (digits.length >= 2) return digits.slice(-2);
 return '#';
}

function formatCallDuration(totalSec: number): string {
 const mins = Math.floor(totalSec / 60);
 const secs = totalSec % 60;
 return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ActiveCallOverlay: React.FC<ActiveCallOverlayProps> = ({
 call,
 onAnswer,
 onEnd,
}) => {
 useLang();
 const { modalHostEl } = useLauncherOverlay();
 const [elapsedSec, setElapsedSec] = useState(0);
 const [muted, setMuted] = useState(false);
 const [speaker, setSpeaker] = useState(false);

 const isRinging = call.state === 'ringing';
 const isDialing = call.state === 'dialing';
 const callerTitle = call.name || call.number || t('Абонент');
 const callerSub = call.name && call.number ? call.number : '';
 const initials = getCallerInitials(call.name, call.number);

 useEffect(() => {
 setElapsedSec(0);
 if (call.state !== 'active') return;
 const id = window.setInterval(() => {
 setElapsedSec((prev) => prev + 1);
 }, 1000);
 return () => window.clearInterval(id);
 }, [call.state, call.number, call.name]);

 useEffect(() => {
 const onKeyDown = (e: KeyboardEvent) => {
 if (e.key === 'Escape') {
 e.preventDefault();
 onEnd();
 }
 };
 window.addEventListener('keydown', onKeyDown);
 return () => window.removeEventListener('keydown', onKeyDown);
 }, [onEnd]);

 const statusText = isRinging
 ? t('Входящий вызов')
 : isDialing
 ? t('Набор номера...')
 : formatCallDuration(elapsedSec);

 const content = (
 <div
 role="dialog"
 aria-modal="true"
 aria-label={isRinging ? t('Входящий вызов') : t('Активный вызов')}
 className={`${
 modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
 } inset-0 z-[70] bg-zinc-950/95 backdrop-blur-xl text-white flex flex-col sm:flex-row items-center justify-center gap-8 sm:gap-16 p-6 sm:p-10 select-none`}
 >
 {/* Caller identity */}
 <div className="flex flex-col items-center text-center max-w-sm min-w-0">
 <div className="relative mb-6 flex items-center justify-center">
 {isRinging && (
 <>
 <span
 aria-hidden="true"
 className="absolute inset-[-14px] rounded-full bg-emerald-500/15 animate-ping"
 />
 <span
 aria-hidden="true"
 className="absolute inset-[-8px] rounded-full bg-emerald-500/20"
 />
 </>
 )}
 <div
 className={`relative w-28 h-28 sm:w-36 sm:h-36 rounded-full flex items-center justify-center font-display text-4xl sm:text-5xl font-bold tracking-tight shadow-2xl ${
 isRinging
 ? 'bg-emerald-600 text-white'
 : isDialing
 ? 'bg-sky-600 text-white'
 : 'bg-teal-600 text-white'
 }`}
 >
 {initials}
 </div>
 </div>

 <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white max-w-full truncate">
 {callerTitle}
 </h2>
 {callerSub && (
 <p className="mt-1.5 text-base sm:text-lg font-mono-tabular text-zinc-400">
 {callerSub}
 </p>
 )}

 <div
 className={`mt-3 text-lg sm:text-xl font-semibold ${
 isRinging
 ? 'text-emerald-400'
 : isDialing
 ? 'text-sky-400'
 : 'font-mono-tabular text-zinc-200'
 }`}
 >
 {statusText}
 </div>

 <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.08] text-zinc-200 text-xs sm:text-sm font-medium">
 <Bluetooth className="w-4 h-4 text-sky-400 shrink-0"/>
 <span>{t('Bluetooth HFP')}</span>
 </div>
 </div>

 {/* Controls */}
 <div className="flex flex-col items-center gap-6">
 {isRinging ? (
 <div className="flex items-center gap-8 sm:gap-12">
 <div className="flex flex-col items-center gap-2.5">
 <button
 type="button"
 onClick={onEnd}
 aria-label={t('Завершить вызов')}
 className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-2xl cursor-pointer car-transition"
 >
 <PhoneOff className="w-10 h-10 sm:w-12 sm:h-12"/>
 </button>
 <span className="text-sm sm:text-base font-semibold text-zinc-300">
 {t('Сброс')}
 </span>
 </div>

 <div className="flex flex-col items-center gap-2.5">
 <button
 type="button"
 onClick={onAnswer}
 aria-label={t('Ответить')}
 className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white flex items-center justify-center shadow-2xl cursor-pointer car-transition"
 >
 <Phone className="w-10 h-10 sm:w-12 sm:h-12" fill="currentColor"/>
 </button>
 <span className="text-sm sm:text-base font-semibold text-zinc-300">
 {t('Ответить')}
 </span>
 </div>
 </div>
 ) : (
 <>
 <div className="flex items-center gap-5">
 <button
 type="button"
 onClick={() => setMuted((prev) => !prev)}
 aria-label={muted ? t('Включить микрофон') : t('Выключить микрофон')}
 aria-pressed={muted}
 className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center cursor-pointer car-transition active:scale-95 ${
 muted
 ? 'bg-white text-zinc-950'
 : 'bg-white/[0.1] hover:bg-white/[0.16] text-white'
 }`}
 >
 {muted ? (
 <MicOff className="w-7 h-7 sm:w-8 sm:h-8"/>
 ) : (
 <Mic className="w-7 h-7 sm:w-8 sm:h-8"/>
 )}
 </button>

 <button
 type="button"
 onClick={() => setSpeaker((prev) => !prev)}
 aria-label={t('Громкая связь')}
 aria-pressed={speaker}
 className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center cursor-pointer car-transition active:scale-95 ${
 speaker
 ? 'bg-white text-zinc-950'
 : 'bg-white/[0.1] hover:bg-white/[0.16] text-white'
 }`}
 >
 <Volume2 className="w-7 h-7 sm:w-8 sm:h-8"/>
 </button>
 </div>

 <div className="flex flex-col items-center gap-2.5">
 <button
 type="button"
 onClick={onEnd}
 aria-label={t('Завершить вызов')}
 className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-2xl cursor-pointer car-transition"
 >
 <PhoneOff className="w-10 h-10 sm:w-12 sm:h-12"/>
 </button>
 <span className="text-sm sm:text-base font-semibold text-zinc-300">
 {t('Сброс')}
 </span>
 </div>
 </>
 )}
 </div>
 </div>
 );

 if (typeof document === 'undefined') return content;
 return createPortal(content, modalHostEl ?? document.body);
};
