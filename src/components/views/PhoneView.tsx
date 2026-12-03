import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  Delete,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Search,
  Volume2,
} from 'lucide-react';
import { INITIAL_CALL_LOGS } from '../../data/defaults';
import type { CallLogItem, HardwareModules } from '../../types/launcher';

interface PhoneViewProps {
  hardware: HardwareModules;
  onEnableBluetooth: () => void;
}

const DIAL_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

export const PhoneView: React.FC<PhoneViewProps> = ({ hardware, onEnableBluetooth }) => {
  const [dialed, setDialed] = useState<string>('');
  const [filter, setFilter] = useState<'all' | 'incoming' | 'missed'>('all');
  const [search, setSearch] = useState<string>('');
  const [activeCall, setActiveCall] = useState<{ name: string; number: string; muted: boolean; speaker: boolean } | null>(null);
  const [callSeconds, setCallSeconds] = useState<number>(0);

  useEffect(() => {
    if (!activeCall) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeCall]);

  const startCall = (name: string, number: string) => {
    if (!hardware.bluetoothEnabled || hardware.airplaneMode || !number.trim()) return;
    setActiveCall({ name, number, muted: false, speaker: true });
  };

  const filteredLogs = INITIAL_CALL_LOGS.filter((item) => {
    const matchFilter = filter === 'all' || item.direction === filter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q || item.name.toLowerCase().includes(q) || item.number.toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  const btReady = hardware.bluetoothEnabled && !hardware.airplaneMode;

  return (
    <div className="h-full p-3 sm:p-5 overflow-y-auto car-scroll">
      {!btReady && (
        <div className="mb-4 bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Bluetooth className="w-5 h-5 text-[var(--accent-color)]" />
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Bluetooth HFP отключен
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Включите Bluetooth для звонков через громкую связь автомобиля
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnableBluetooth}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            Включить Bluetooth
          </button>
        </div>
      )}

      {activeCall && (
        <div className="mb-4 bg-zinc-900 dark:bg-zinc-950 text-white border border-zinc-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-zinc-400">Bluetooth Hands-Free · Идет вызов</div>
            <div className="font-display text-lg font-semibold">
              {activeCall.name} ·{' '}
              <span className="font-mono-tabular text-sm text-zinc-300">
                {String(Math.floor(callSeconds / 60)).padStart(2, '0')}:
                {String(callSeconds % 60).padStart(2, '0')}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveCall((c) => (c ? { ...c, muted: !c.muted } : null))}
              className={`min-w-[44px] min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                activeCall.muted ? 'bg-white text-zinc-900' : 'bg-zinc-800 text-zinc-200'
              }`}
            >
              {activeCall.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              Микрофон
            </button>
            <button
              type="button"
              onClick={() => setActiveCall((c) => (c ? { ...c, speaker: !c.speaker } : null))}
              className={`min-w-[44px] min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                activeCall.speaker ? 'bg-zinc-800 text-white' : 'bg-zinc-700 text-zinc-300'
              }`}
            >
              <Volume2 className="w-4 h-4" />
              Салон
            </button>
            <button
              type="button"
              onClick={() => setActiveCall(null)}
              className="min-h-[44px] px-4 rounded-xl bg-[#D71921] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              Сброс
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.25fr] gap-4">
        {/* Left: Touch Dialer Keypad */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="h-14 px-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <span className="font-mono-tabular text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {dialed || 'Введите номер'}
            </span>
            {dialed && (
              <button
                type="button"
                onClick={() => setDialed((prev) => prev.slice(0, -1))}
                aria-label="Удалить цифру"
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {DIAL_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setDialed((prev) => (prev.length < 18 ? prev + key : prev))}
                className="min-h-[54px] rounded-xl bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 font-mono-tabular text-xl font-semibold text-zinc-900 dark:text-zinc-100 car-transition cursor-pointer"
              >
                {key}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!btReady || !dialed}
            onClick={() => startCall(dialed, dialed)}
            className="min-h-[52px] w-full rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            <Phone className="w-4 h-4" />
            Позвонить ({hardware.bluetoothDevice})
          </button>
        </section>

        {/* Right: Recent Calls & Contacts */}
        <section className="bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'incoming', label: 'Входящие' },
                  { id: 'missed', label: 'Пропущенные' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск контакта..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 flex-1 overflow-y-auto car-scroll">
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Нет записей по выбранному фильтру
              </div>
            ) : (
              filteredLogs.map((log: CallLogItem) => (
                <button
                  key={log.id}
                  type="button"
                  disabled={!btReady}
                  onClick={() => startCall(log.name, log.number)}
                  className="w-full min-h-[60px] p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 car-transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                      {log.direction === 'missed' ? (
                        <PhoneMissed className="w-4 h-4 text-[var(--accent-color)]" />
                      ) : log.direction === 'incoming' ? (
                        <PhoneIncoming className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <PhoneOutgoing className="w-4 h-4 text-zinc-500" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {log.name}
                      </div>
                      <div className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                        {log.number}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                    {log.time}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
