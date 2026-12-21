import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Delete,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  PhoneOff,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { CallLogItem, HardwareModules, PhoneContact } from '../../types/launcher';
import type { NativePhoneCallState, NativePermissionsSnapshot } from '../../types/nativeBridge';
import {
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  subscribeNativeEvent,
} from '../../utils/nativeBridge';
import { getAppLocale, t, useLang } from '../../utils/i18n';
import {
  BACKUP_RESTORED_EVENT,
  notifyExtraStoreDirty,
  sanitizeCallLogs,
  sanitizePhoneContacts,
} from '../../utils/backup';
import { safeLocalStorageSet } from '../../utils/errorLog';
import { matchT9Contacts } from '../../utils/phoneContacts';
import { useTimedConfirm } from '../../hooks/useTimedConfirm';

interface PhoneViewProps {
  hardware: HardwareModules;
  onEnableBluetooth: () => void;
}

const DIAL_PAD: { key: string; sub?: string }[] = [
  { key: '1' },
  { key: '2', sub: 'ABC' },
  { key: '3', sub: 'DEF' },
  { key: '4', sub: 'GHI' },
  { key: '5', sub: 'JKL' },
  { key: '6', sub: 'MNO' },
  { key: '7', sub: 'PQRS' },
  { key: '8', sub: 'TUV' },
  { key: '9', sub: 'WXYZ' },
  { key: '*' },
  { key: '0', sub: '+' },
  { key: '#' },
];

const CALL_LOGS_KEY = 'moondrive_call_logs_v1';
const LEGACY_CALL_LOGS_KEY = 'monodrive_call_logs_v1';
const CONTACTS_KEY = 'moondrive_contacts_v1';
const LEGACY_CONTACTS_KEY = 'monodrive_contacts_v1';

type PhoneTab = 'recent' | 'favorites' | 'contacts';

function loadCallLogs(): CallLogItem[] {
  try {
    const raw = localStorage.getItem(CALL_LOGS_KEY) ?? localStorage.getItem(LEGACY_CALL_LOGS_KEY);
    if (!raw) return [];
    return sanitizeCallLogs(JSON.parse(raw));
  } catch {
    return [];
  }
}

function loadContacts(): PhoneContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_KEY) ?? localStorage.getItem(LEGACY_CONTACTS_KEY);
    if (!raw) return [];
    return sanitizePhoneContacts(JSON.parse(raw));
  } catch {
    return [];
  }
}

function getInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '#';
  const ch = trimmed[0];
  return /[0-9+]/.test(ch) ? ch : ch.toUpperCase();
}

export const PhoneView: React.FC<PhoneViewProps> = ({ hardware, onEnableBluetooth }) => {
  useLang();
  const [dialed, setDialed] = useState<string>('');
  const [activeTab, setActiveTab] = useState<PhoneTab>('recent');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [addFormOpen, setAddFormOpen] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>('');
  const [newNumber, setNewNumber] = useState<string>('');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [callLogs, setCallLogs] = useState<CallLogItem[]>(() => loadCallLogs());
  const [contacts, setContacts] = useState<PhoneContact[]>(() => loadContacts());
  const [activeCall, setActiveCall] = useState<NativePhoneCallState | null>(null);
  const [needsPhonePerm, setNeedsPhonePerm] = useState<boolean>(false);
  const [confirmClearLogs, setConfirmClearLogs] = useTimedConfirm<boolean>();
  const [confirmDeleteContactId, setConfirmDeleteContactId] = useTimedConfirm<string>();
  const listScrollRef = useRef<HTMLDivElement | null>(null);

  const t9Matches = useMemo(() => matchT9Contacts(contacts, dialed, 3), [contacts, dialed]);

  const skipCallLogsDirtyRef = useRef<boolean>(true);
  const skipContactsDirtyRef = useRef<boolean>(true);

  useEffect(() => {
    const onBackupRestored = () => {
      skipCallLogsDirtyRef.current = true;
      skipContactsDirtyRef.current = true;
      setCallLogs(loadCallLogs());
      setContacts(loadContacts());
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, onBackupRestored);
  }, []);

  useEffect(() => {
    setConfirmClearLogs(null);
    setConfirmDeleteContactId(null);
    if (listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, setConfirmClearLogs, setConfirmDeleteContactId]);

  useEffect(() => {
    safeLocalStorageSet(CALL_LOGS_KEY, JSON.stringify(callLogs), 'CALL_LOGS_SAVE_ERROR');
    if (skipCallLogsDirtyRef.current) {
      skipCallLogsDirtyRef.current = false;
      return;
    }
    notifyExtraStoreDirty();
  }, [callLogs]);

  useEffect(() => {
    safeLocalStorageSet(CONTACTS_KEY, JSON.stringify(contacts), 'CONTACTS_SAVE_ERROR');
    if (skipContactsDirtyRef.current) {
      skipContactsDirtyRef.current = false;
      return;
    }
    notifyExtraStoreDirty();
  }, [contacts]);

  useEffect(() => {
    const refreshFromNative = () => {
      const bridge = getNativeBridge();
      if (!bridge) return;
      const st = parseBridgePayload<NativePhoneCallState & { permissionGranted?: boolean }>(
        bridge.getPhoneState?.(),
      );
      if (st && typeof st === 'object') {
        if (typeof st.permissionGranted === 'boolean') {
          setNeedsPhonePerm(!st.permissionGranted);
        }
        if (st.state === 'idle') {
          setActiveCall(null);
        } else if (st.state) {
          setActiveCall(st);
        }
      }
      const nativeContacts = parseBridgePayload<PhoneContact[]>(bridge.getContacts?.());
      if (Array.isArray(nativeContacts) && nativeContacts.length > 0) {
        setContacts(nativeContacts);
      }
      const nativeLogs = parseBridgePayload<CallLogItem[]>(bridge.getCallLogs?.());
      if (Array.isArray(nativeLogs) && nativeLogs.length > 0) {
        setCallLogs(nativeLogs);
      }
    };

    refreshFromNative();

    const onPhoneEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativePhoneCallState>).detail;
      if (!detail || typeof detail !== 'object') return;
      if (Array.isArray(detail.contacts)) setContacts(detail.contacts);
      if (Array.isArray(detail.callLogs)) setCallLogs(detail.callLogs);
      if (detail.state === 'idle') {
        setActiveCall(null);
      } else if (detail.state) {
        setActiveCall(detail);
      }
    };

    const onPermEvent = (ev: Event) => {
      const snap = (ev as CustomEvent<NativePermissionsSnapshot>).detail;
      const phoneItem = snap?.permissions?.find((p) => p.key === 'phone');
      if (phoneItem) {
        setNeedsPhonePerm(!phoneItem.granted);
        if (phoneItem.granted) {
          refreshFromNative();
        }
      }
    };

    const unsubPhone = subscribeNativeEvent('phone', onPhoneEvent);
    const unsubPerms = subscribeNativeEvent('permissions', onPermEvent);
    return () => {
      unsubPhone();
      unsubPerms();
    };
  }, []);

  const hasNativePhone = Boolean(getNativeBridge()?.dial);
  const btReady = hardware.bluetoothEnabled && !hardware.airplaneMode;
  const canDial = btReady || hasNativePhone;

  const requestPhonePermission = () => {
    const bridge = getNativeBridge();
    if (!bridge?.requestPermission) return;
    const res = parseBridgeOperationResult(bridge.requestPermission('phone'));
    if (res.status === 'rejected' || res.status === 'error') {
      setSyncNotice(res.reason ?? t('Откройте настройки Android и разрешите доступ к телефону и контактам'));
    } else if (res.message) {
      setSyncNotice(res.message);
    }
  };

  const startCall = (name: string, number: string) => {
    if (!canDial || !number.trim()) return;
    const trimmedNum = number.trim();
    const nowTime = new Date().toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });
    const entry: CallLogItem = {
      id: `call-${Date.now()}`,
      name: name.trim() || trimmedNum,
      number: trimmedNum,
      time: nowTime,
      direction: 'outgoing',
    };

    const bridge = getNativeBridge();
    if (bridge?.dial) {
      const res = parseBridgeOperationResult(bridge.dial(trimmedNum));
      if (res.status === 'success') {
        setCallLogs((prev) => [entry, ...prev].slice(0, 50));
        if (res.message) setSyncNotice(res.message);
      } else {
        setSyncNotice(res.reason ?? t('Не удалось выполнить вызов'));
      }
    } else {
      setCallLogs((prev) => [entry, ...prev].slice(0, 50));
      window.location.href = `tel:${encodeURIComponent(trimmedNum)}`;
    }
  };

  const syncFromHeadUnitOrBrowser = async () => {
    setSyncNotice(null);
    const bridge = getNativeBridge();
    if (bridge?.syncPhone) {
      const res = parseBridgeOperationResult(bridge.syncPhone());
      if (res.status === 'success') {
        const extraContacts = (res as unknown as { contacts?: PhoneContact[] }).contacts;
        const extraLogs = (res as unknown as { callLogs?: CallLogItem[] }).callLogs;
        if (Array.isArray(extraContacts)) setContacts(extraContacts);
        if (Array.isArray(extraLogs)) setCallLogs(extraLogs);
        setSyncNotice(res.message ?? t('Контакты и журнал вызовов синхронизированы'));
        return;
      }
      if (res.code === 'PHONE_PERMISSION_DENIED') {
        setNeedsPhonePerm(true);
        setSyncNotice(res.reason ?? t('Выдайте разрешения «Телефон и контакты» для чтения книги и журнала'));
        return;
      }
    }

    let syncedAnything = false;

    if (bridge?.getCallLogs) {
      const parsed = parseBridgePayload<CallLogItem[]>(bridge.getCallLogs());
      if (Array.isArray(parsed)) {
        setCallLogs(parsed);
        syncedAnything = true;
      }
    }

    if (bridge?.getContacts) {
      const parsed = parseBridgePayload<PhoneContact[]>(bridge.getContacts());
      if (Array.isArray(parsed)) {
        setContacts(parsed);
        syncedAnything = true;
      }
    }

    if (syncedAnything) {
      setSyncNotice(t('Синхронизировано с Android устройством'));
      return;
    }

    // Try Web Contact Picker API on Android Chrome / WebView if available
    const nav = navigator as unknown as {
      contacts?: {
        select: (
          props: string[],
          opts?: { multiple?: boolean },
        ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    };

    if (nav.contacts?.select) {
      try {
        const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
        if (Array.isArray(picked) && picked.length > 0) {
          const imported: PhoneContact[] = picked
            .filter((p) => p.tel && p.tel.length > 0)
            .map((p, i) => ({
              id: `ct-${Date.now()}-${i}`,
              name: p.name?.[0]?.trim() || p.tel?.[0] || t('Контакт'),
              number: p.tel?.[0]?.trim() || '',
              favorite: false,
            }));
          if (imported.length > 0) {
            setContacts((prev) => {
              const existingNums = new Set(prev.map((c) => c.number));
              const unique = imported.filter((c) => !existingNums.has(c.number));
              return [...unique, ...prev];
            });
            setActiveTab('contacts');
            setSyncNotice(t('Импортировано контактов: {}', imported.length));
            return;
          }
        }
      } catch {
        setSyncNotice(t('Выбор контактов отменён'));
        return;
      }
    }

    setSyncNotice(
      btReady
        ? t('Подключите телефон с профилем PBAP в Android ГУ для автосинхронизации')
        : t('Включите Bluetooth HFP для синхронизации с телефоном'),
    );
  };

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNumber.trim()) return;
    const item: PhoneContact = {
      id: `ct-${Date.now()}`,
      name: newName.trim() || newNumber.trim(),
      number: newNumber.trim(),
      favorite: activeTab === 'favorites',
    };
    setContacts((prev) => [item, ...prev]);
    setNewName('');
    setNewNumber('');
    setAddFormOpen(false);
  };

  const toggleFavoriteContact = (id: string) => {
    setContacts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, favorite: !c.favorite } : c)),
    );
  };

  const removeContact = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
  };

  const q = search.trim().toLowerCase();

  const filteredLogs = callLogs.filter(
    (item) =>
      !q || item.name.toLowerCase().includes(q) || item.number.toLowerCase().includes(q),
  );

  const filteredContacts = contacts.filter((c) => {
    const matchTab = activeTab === 'favorites' ? Boolean(c.favorite) : true;
    const matchQ = !q || c.name.toLowerCase().includes(q) || c.number.toLowerCase().includes(q);
    return matchTab && matchQ;
  });

  return (
    <div className="h-full p-2.5 sm:p-4 lg:p-5 overflow-y-auto sm:overflow-hidden car-scroll flex flex-col gap-2.5 sm:gap-3">
      {activeCall && (
        <div className="shrink-0 p-2.5 sm:px-4 rounded-2xl bg-zinc-900 dark:bg-zinc-700 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-zinc-300">
              {activeCall.state === 'ringing'
                ? t('Входящий вызов')
                : activeCall.state === 'dialing'
                  ? t('Набор номера...')
                  : t('Разговор HFP')}
            </div>
            <div className="text-sm font-semibold truncate">
              {activeCall.name || activeCall.number || t('Абонент')}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeCall.state === 'ringing' && (
              <button
                type="button"
                onClick={() => {
                  const res = parseBridgeOperationResult(getNativeBridge()?.answerCall?.());
                  if (res.status !== 'success') {
                    setSyncNotice(res.reason ?? t('Не удалось принять вызов'));
                  }
                }}
                aria-label={t('Ответить')}
                className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-emerald-600 text-white inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                {t('Ответить')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const res = parseBridgeOperationResult(getNativeBridge()?.endCall?.());
                if (res.status !== 'success') {
                  setSyncNotice(res.reason ?? t('Не удалось завершить вызов'));
                }
                setActiveCall(null);
              }}
              aria-label={t('Завершить вызов')}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              <PhoneOff className="w-4 h-4" />
              {t('Сброс')}
            </button>
          </div>
        </div>
      )}

      {hasNativePhone && needsPhonePerm && (
        <div className="shrink-0 md-card px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Phone className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {t('Нужен доступ «Телефон и контакты» для звонков, книги и истории вызовов')}
            </span>
          </div>
          <button
            type="button"
            onClick={requestPhonePermission}
            className="min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            {t('Разрешить доступ')}
          </button>
        </div>
      )}

      {!btReady && !hasNativePhone && (
        <div className="shrink-0 md-card px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Bluetooth className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {t('Bluetooth HFP отключен · включите для звонков по громкой связи')}
            </span>
          </div>
          <button
            type="button"
            onClick={onEnableBluetooth}
            className="min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            {t('Включить Bluetooth')}
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-[minmax(232px,0.82fr)_1.45fr] gap-3 sm:gap-5 lg:gap-6 items-stretch">
        {/* Left: Clean Automotive Touch Dialer */}
        <section className="min-h-0 flex flex-col items-center px-1 sm:px-2 py-1 sm:overflow-y-auto car-scroll">
          <div className="w-full max-w-[290px] my-auto flex flex-col items-center gap-2 lg:gap-3.5 [@media(max-height:660px)]:gap-1.5">
            {/* Number Display */}
            <div className="w-full h-8 lg:h-11 [@media(max-height:660px)]:h-8 flex items-center justify-center px-2 shrink-0">
              <span
                className={`font-mono-tabular tracking-wider truncate ${
                    dialed
                      ? 'text-xl sm:text-2xl lg:text-3xl [@media(max-height:660px)]:text-xl font-bold text-zinc-900 dark:text-zinc-100'
                      : 'text-xs sm:text-sm text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {dialed || t('Введите номер')}
                </span>
              </div>

              {/* T9 Contact Suggestions */}
              {t9Matches.length > 0 && (
                <div
                  role="listbox"
                  aria-label={t('Подсказки контактов')}
                  className="w-full max-h-[54px] lg:max-h-[106px] [@media(max-height:660px)]:max-h-[50px] overflow-y-auto car-scroll flex flex-col gap-1.5 shrink-0"
                >
                  {t9Matches.map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      disabled={!canDial}
                      onClick={() => startCall(match.name, match.number)}
                      className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl bg-zinc-100/90 dark:bg-white/[0.07] hover:bg-zinc-200/80 dark:hover:bg-white/[0.12] flex items-center gap-2.5 text-left cursor-pointer disabled:opacity-45 car-transition active:scale-[0.98]"
                    >
                      <span
                        className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent-color) 18%, transparent)',
                          color: 'var(--accent-color)',
                        }}
                      >
                        {getInitial(match.name)}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                          {match.name}
                        </span>
                        <span className="block text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate leading-tight mt-0.5">
                          {match.number}
                        </span>
                      </span>
                      <span className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-emerald-500 dark:text-emerald-400 bg-emerald-500/10">
                        <Phone className="w-4 h-4" fill="currentColor" />
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* 3x4 T9 Keypad */}
              <div className="w-full grid grid-cols-3 gap-2 lg:gap-3 [@media(max-height:660px)]:gap-1.5">
                {DIAL_PAD.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setDialed((prev) => (prev.length < 18 ? prev + item.key : prev))}
                    onContextMenu={
                      item.key === '0'
                        ? (e) => {
                            e.preventDefault();
                            setDialed((prev) => (prev.length < 18 ? prev + '+' : prev));
                          }
                        : undefined
                    }
                    className="min-h-[44px] h-11 lg:h-14 [@media(max-height:660px)]:h-11 md-card hover:bg-zinc-100/80 dark:hover:bg-zinc-700/70 flex flex-col items-center justify-center leading-none car-transition cursor-pointer active:scale-[0.97]"
                  >
                    <span className="font-mono-tabular text-lg lg:text-xl [@media(max-height:660px)]:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                      {item.key}
                    </span>
                    {item.sub && (
                      <span className="font-mono-tabular text-[10px] tracking-wider text-zinc-500 dark:text-zinc-400 mt-0.5 lg:mt-1 [@media(max-height:660px)]:mt-0.5">
                        {item.sub}
                      </span>
                    )}
                  </button>
                ))}
            </div>

            {/* Bottom Row: Spacer / Circular Call Button / Backspace */}
            <div className="w-full grid grid-cols-3 items-center pt-0.5 lg:pt-1">
              <div className="flex justify-center">
                {!dialed && (
                  <button
                    type="button"
                    onClick={() => setDialed('+')}
                    aria-label={t('Ввести плюс')}
                    title="+"
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={!canDial || !dialed}
                  onClick={() => startCall(dialed, dialed)}
                  aria-label={t('Позвонить')}
                  title={
                    hardware.bluetoothDevice
                      ? t('Позвонить ({})', hardware.bluetoothDevice)
                      : t('Позвонить')
                  }
                  className="w-12 h-12 lg:w-14 lg:h-14 [@media(max-height:660px)]:w-11 [@media(max-height:660px)]:h-11 rounded-full flex items-center justify-center disabled:opacity-35 car-transition cursor-pointer shadow-sm"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                >
                  <Phone className="w-5 h-5" />
                </button>
              </div>

              <div className="flex justify-center">
                {dialed && (
                  <button
                    type="button"
                    onClick={() => setDialed((prev) => prev.slice(0, -1))}
                    onDoubleClick={() => setDialed('')}
                    aria-label={t('Удалить цифру')}
                    title={t('Удалить цифру')}
                    className="w-11 h-11 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200/80 dark:border-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Delete className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Underline Tabs + Sync/Search Toolbar + Call / Contact Rows */}
        <section className="min-h-[220px] sm:min-h-0 flex flex-col gap-2.5 sm:gap-3">
          {/* Header Tabs & Actions */}
          <div className="flex items-stretch justify-between gap-2 sm:gap-3 border-b border-zinc-200/80 dark:border-zinc-700 px-1 shrink-0">
            <div className="flex items-stretch gap-3.5 sm:gap-5 lg:gap-7 -mb-px overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'recent', label: t('Недавние') },
                  { id: 'favorites', label: t('Избранное') },
                  { id: 'contacts', label: t('Контакты') },
                ] as { id: PhoneTab; label: string }[]
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center pb-1.5 text-xs sm:text-sm font-medium car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-zinc-900 dark:text-zinc-100 font-semibold'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <span
                        className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full"
                        style={{ backgroundColor: 'var(--accent-color)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 pb-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  if (searchOpen) setSearch('');
                }}
                title={t('Поиск')}
                aria-label={t('Поиск')}
                className={`w-9 h-9 rounded-xl flex items-center justify-center car-transition cursor-pointer ${
                  searchOpen
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => void syncFromHeadUnitOrBrowser()}
                title={t('Синхронизировать с телефоном')}
                aria-label={t('Синхронизировать с телефоном')}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700 car-transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              {activeTab === 'recent' ? (
                callLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLogs((prev) => (prev ? null : true))}
                    title={t('Очистить недавние')}
                    aria-label={t('Очистить недавние')}
                    aria-expanded={Boolean(confirmClearLogs)}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center car-transition cursor-pointer ${
                      confirmClearLogs
                        ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setAddFormOpen((v) => !v)}
                  title={t('Добавить контакт')}
                  aria-label={t('Добавить контакт')}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center car-transition cursor-pointer ${
                    addFormOpen
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Inline Confirm: Clear Recent Call Logs */}
          {activeTab === 'recent' && confirmClearLogs && callLogs.length > 0 && (
            <div className="shrink-0 p-2.5 sm:px-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {t('Очистить историю вызовов ({})?', callLogs.length)}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setConfirmClearLogs(null)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  {t('Отмена')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCallLogs([]);
                    setConfirmClearLogs(null);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('Очистить')}
                </button>
              </div>
            </div>
          )}

          {/* Optional Search Input */}
          {searchOpen && (
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Поиск по имени или номеру...')}
                className="w-full h-10 pl-10 pr-9 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('Очистить поиск')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Optional Add Contact Form */}
          {addFormOpen && activeTab !== 'recent' && (
            <form
              onSubmit={handleAddContact}
              className="shrink-0 p-3 md-card flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t('Имя контакта')}
                className="flex-1 min-w-[130px] h-9 px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <input
                type="tel"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                placeholder={t('Номер телефона')}
                className="flex-1 min-w-[130px] h-9 px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newNumber.trim()}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
              >
                {t('Сохранить')}
              </button>
            </form>
          )}

          {syncNotice && (
            <div className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400 px-1 flex items-center justify-between gap-2">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
                aria-label={t('Скрыть уведомление')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Rows */}
          <div ref={listScrollRef} className="flex-1 min-h-0 overflow-y-auto car-scroll space-y-2 pr-0.5">
            {activeTab === 'recent' ? (
              filteredLogs.length === 0 ? (
                <div className="h-full min-h-[120px] sm:min-h-[160px] flex flex-col items-start justify-center text-left gap-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 px-3 max-w-sm mx-auto">
                  <Phone className="w-7 h-7 text-zinc-500 dark:text-zinc-400" />
                  <span>{t('История вызовов пуста · наберите номер или синхронизируйте HFP')}</span>
                </div>
              ) : (
                filteredLogs.map((log) => {
                  const isMissed = log.direction === 'missed';
                  return (
                    <button
                      key={log.id}
                      type="button"
                      disabled={!canDial}
                      onClick={() => startCall(log.name, log.number)}
                      className="w-full px-4 py-3 md-card hover:bg-zinc-50/80 dark:hover:bg-[#333742]/80 disabled:opacity-50 flex items-center gap-3.5 text-left car-transition cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-[#333742] border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-center text-xs font-semibold text-zinc-700 dark:text-zinc-300 shrink-0">
                        {getInitial(log.name)}
                      </span>

                      <span
                        className={`flex-1 min-w-0 text-sm font-medium truncate ${
                          isMissed
                            ? 'text-[var(--accent-color)]'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {log.name}
                      </span>

                      <span
                        className={`font-mono-tabular text-xs sm:text-sm shrink-0 ${
                          isMissed
                            ? 'text-[var(--accent-color)]'
                            : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {log.number}
                      </span>

                      <span className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400 w-11 text-right shrink-0">
                        {log.time}
                      </span>

                      <span className="shrink-0">
                        {log.direction === 'missed' ? (
                          <PhoneMissed className="w-4 h-4 text-[var(--accent-color)]" />
                        ) : log.direction === 'incoming' ? (
                          <PhoneIncoming className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <PhoneOutgoing className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                        )}
                      </span>
                    </button>
                  );
                })
              )
            ) : filteredContacts.length === 0 ? (
              <div className="h-full min-h-[120px] sm:min-h-[160px] flex flex-col items-start justify-center text-left gap-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 px-3 max-w-sm mx-auto">
                <UserPlus className="w-7 h-7 text-zinc-500 dark:text-zinc-400" />
                <span>
                  {activeTab === 'favorites'
                    ? t('Избранных контактов пока нет')
                    : t('Список контактов пуст · добавьте контакт или синхронизируйте с телефоном')}
                </span>
              </div>
            ) : (
              filteredContacts.map((contact) => (
                <div
                  key={contact.id}
                  className="w-full px-4 py-3 md-card flex items-center gap-3.5"
                >
                  <button
                    type="button"
                    disabled={!canDial}
                    onClick={() => startCall(contact.name, contact.number)}
                    className="flex-1 min-w-0 flex items-center gap-3.5 text-left disabled:opacity-50 cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-[#333742] border border-zinc-200/70 dark:border-zinc-700 flex items-center justify-center text-xs font-semibold text-zinc-700 dark:text-zinc-300 shrink-0">
                      {getInitial(contact.name)}
                    </span>

                    <span className="flex-1 min-w-0 text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {contact.name}
                    </span>

                    <span className="font-mono-tabular text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 shrink-0">
                      {contact.number}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFavoriteContact(contact.id)}
                    aria-label={contact.favorite ? t('Убрать из избранного') : t('В избранное')}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
                      contact.favorite
                        ? 'text-[var(--accent-color)]'
                        : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${contact.favorite ? 'fill-current' : ''}`} />
                  </button>

                  {confirmDeleteContactId === contact.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          removeContact(contact.id);
                          setConfirmDeleteContactId(null);
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('Удалить')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteContactId(null)}
                        className="min-h-[40px] px-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
                      >
                        {t('Отмена')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteContactId(contact.id)}
                        aria-label={t('Удалить контакт {}', contact.name)}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={!canDial}
                        onClick={() => startCall(contact.name, contact.number)}
                        aria-label={t('Позвонить {}', contact.name)}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
