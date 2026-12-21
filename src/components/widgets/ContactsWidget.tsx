import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  HardwareModules,
  HomeWidgetStyle,
  PhoneContact,
  PinnedContactItem,
  WidgetSize,
} from '../../types/launcher';
import type { NativePhoneCallState } from '../../types/nativeBridge';
import { BACKUP_RESTORED_EVENT } from '../../utils/backup';
import { t, useLang } from '../../utils/i18n';
import { subscribeNativeEvent } from '../../utils/nativeBridge';
import {
  CONTACTS_UPDATED_EVENT,
  dialContactNumber,
  getContactInitials,
  loadStoredContacts,
  normalizePhoneKey,
  readNativeContacts,
  saveStoredContacts,
} from '../../utils/phoneContacts';
import { useLauncherOverlay } from '../LauncherOverlayContext';
import { WidgetSizeButton } from './WidgetSizeButton';

const MAX_PINNED_CONTACTS = 3;

const AVATAR_TONES = [
  {
    ring: 'ring-rose-500/35 dark:ring-rose-400/35',
    bg: 'bg-rose-500/12 dark:bg-rose-500/16',
    text: 'text-rose-700 dark:text-rose-200',
  },
  {
    ring: 'ring-sky-500/35 dark:ring-sky-400/35',
    bg: 'bg-sky-500/12 dark:bg-sky-500/16',
    text: 'text-sky-700 dark:text-sky-200',
  },
  {
    ring: 'ring-emerald-500/35 dark:ring-emerald-400/35',
    bg: 'bg-emerald-500/12 dark:bg-emerald-500/16',
    text: 'text-emerald-700 dark:text-emerald-200',
  },
] as const;

function getAvatarTone(index: number) {
  return AVATAR_TONES[index % AVATAR_TONES.length];
}

interface ContactsWidgetProps {
  size: WidgetSize;
  widgetStyle?: HomeWidgetStyle;
  pinnedContacts?: PinnedContactItem[];
  hardwareModules?: HardwareModules;
  onUpdatePinnedContacts?: (next: PinnedContactItem[]) => void;
  onOpenPhone?: () => void;
  onCycleSize: () => void;
}

export const ContactsWidget = React.memo<ContactsWidgetProps>(({
  size,
  widgetStyle = 'compact',
  pinnedContacts = [],
  hardwareModules,
  onUpdatePinnedContacts,
  onOpenPhone,
  onCycleSize,
}) => {
  useLang();
  const { modalHostEl } = useLauncherOverlay();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [availableContacts, setAvailableContacts] = useState<PhoneContact[]>(() => {
    const native = readNativeContacts();
    return native && native.length > 0 ? native : loadStoredContacts();
  });
  const [search, setSearch] = useState('');
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const pinned = useMemo(() => pinnedContacts.slice(0, MAX_PINNED_CONTACTS), [pinnedContacts]);
  const isFull = size === 'full';
  const isColumn = size === 'column';
  const isExpandedStyle = widgetStyle === 'expanded';

  const refreshContacts = useCallback(() => {
    const native = readNativeContacts();
    if (native && native.length > 0) {
      setAvailableContacts(native);
      return;
    }
    setAvailableContacts(loadStoredContacts());
  }, []);

  useEffect(() => {
    refreshContacts();
    const onPhoneEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativePhoneCallState>).detail;
      if (detail && Array.isArray(detail.contacts)) {
        setAvailableContacts(detail.contacts);
      }
    };
    const unsubPhone = subscribeNativeEvent('phone', onPhoneEvent);
    window.addEventListener(BACKUP_RESTORED_EVENT, refreshContacts);
    window.addEventListener(CONTACTS_UPDATED_EVENT, refreshContacts);
    return () => {
      unsubPhone();
      window.removeEventListener(BACKUP_RESTORED_EVENT, refreshContacts);
      window.removeEventListener(CONTACTS_UPDATED_EVENT, refreshContacts);
    };
  }, [refreshContacts]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!pickerOpen) return;
    refreshContacts();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerOpen, refreshContacts]);

  const handleCall = (contact: PinnedContactItem) => {
    const res = dialContactNumber(contact.name, contact.number, hardwareModules);
    if (res.notice) {
      setNotice(res.notice);
    }
  };

  const isContactPinned = useCallback(
    (contact: Pick<PinnedContactItem, 'id' | 'number'>) => {
      const key = normalizePhoneKey(contact.number);
      return pinned.some((p) => p.id === contact.id || normalizePhoneKey(p.number) === key);
    },
    [pinned],
  );

  const handleTogglePin = (contact: PhoneContact) => {
    if (!onUpdatePinnedContacts) return;
    const key = normalizePhoneKey(contact.number);
    const exists = pinned.some((p) => p.id === contact.id || normalizePhoneKey(p.number) === key);

    if (exists) {
      onUpdatePinnedContacts(
        pinned.filter((p) => p.id !== contact.id && normalizePhoneKey(p.number) !== key),
      );
      return;
    }

    if (pinned.length >= MAX_PINNED_CONTACTS) {
      setNotice(t('Можно закрепить до 3 контактов'));
      return;
    }

    onUpdatePinnedContacts([
      ...pinned,
      {
        id: contact.id,
        name: contact.name,
        number: contact.number,
      },
    ]);
  };

  const handleUnpinSlot = (id: string) => {
    if (!onUpdatePinnedContacts) return;
    onUpdatePinnedContacts(pinned.filter((p) => p.id !== id));
  };

  const handleMoveSlot = (index: number, delta: -1 | 1) => {
    if (!onUpdatePinnedContacts) return;
    const target = index + delta;
    if (target < 0 || target >= pinned.length) return;
    const next = [...pinned];
    [next[index], next[target]] = [next[target], next[index]];
    onUpdatePinnedContacts(next);
  };

  const handleAddAndPin = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNumber = newNumber.trim();
    if (!trimmedNumber) return;
    const trimmedName = newName.trim() || trimmedNumber;
    const newItem: PhoneContact = {
      id: `ct-${Date.now()}`,
      name: trimmedName,
      number: trimmedNumber,
      favorite: true,
    };

    const key = normalizePhoneKey(trimmedNumber);
    const existingList = loadStoredContacts();
    const alreadyInBook = existingList.find((c) => normalizePhoneKey(c.number) === key);
    if (!alreadyInBook) {
      const updatedBook = [newItem, ...existingList];
      saveStoredContacts(updatedBook);
      setAvailableContacts(updatedBook);
    }

    const pinTarget = alreadyInBook ?? newItem;
    if (onUpdatePinnedContacts && !isContactPinned(pinTarget)) {
      if (pinned.length >= MAX_PINNED_CONTACTS) {
        setNotice(t('Контакт сохранён, но уже закреплено 3 контакта'));
      } else {
        onUpdatePinnedContacts([
          ...pinned,
          { id: pinTarget.id, name: pinTarget.name, number: pinTarget.number },
        ]);
      }
    }

    setNewName('');
    setNewNumber('');
    setAddFormOpen(false);
  };

  const openPicker = () => {
    setSearch('');
    setAddFormOpen(false);
    setPickerOpen(true);
  };

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...availableContacts].sort((a, b) => {
      if (Boolean(a.favorite) !== Boolean(b.favorite)) return a.favorite ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    if (!q) return sorted;
    return sorted.filter(
      (c) => c.name.toLowerCase().includes(q) || c.number.toLowerCase().includes(q),
    );
  }, [availableContacts, search]);

  const renderAvatar = (name: string, index: number, className: string) => {
    const tone = getAvatarTone(index);
    return (
      <div
        aria-hidden="true"
        className={`rounded-full flex items-center justify-center font-bold tracking-tight shrink-0 ring-1 select-none ${tone.bg} ${tone.text} ${tone.ring} ${className}`}
      >
        {getContactInitials(name)}
      </div>
    );
  };

  const modalNode = pickerOpen ? (
    <div
      className={`${
        modalHostEl ? 'pointer-events-auto absolute' : 'fixed'
      } inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4`}
      onClick={() => setPickerOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={t('Закреплённые контакты')}
    >
      <div
        data-gesture-ignore="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl sm:rounded-3xl bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700/80 p-3.5 sm:p-4 shadow-2xl text-zinc-900 dark:text-zinc-100 flex flex-col gap-2.5 max-h-full overflow-hidden"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
              <span>{t('Закреплённые контакты')}</span>
              <span className="text-xs font-mono-tabular font-medium text-zinc-500 dark:text-zinc-400">
                {pinned.length}/{MAX_PINNED_CONTACTS}
              </span>
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              {t('Выберите до 3 контактов для быстрого звонка с главного экрана')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            aria-label={t('Закрыть')}
            title={t('Закрыть')}
            className="w-9 h-9 rounded-xl grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white bg-zinc-100/80 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer car-transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Pinned Slots Preview */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 shrink-0">
          {[0, 1, 2].map((slotIdx) => {
            const item = pinned[slotIdx];
            if (!item) {
              return (
                <div
                  key={`empty-${slotIdx}`}
                  className="min-h-[38px] rounded-xl border border-dashed border-zinc-200 dark:border-zinc-700/80 px-2.5 py-1 flex items-center justify-center text-[11px] text-zinc-400 dark:text-zinc-500"
                >
                  {t('Слот {}', slotIdx + 1)}
                </div>
              );
            }
            return (
              <div
                key={item.id}
                className="min-h-[38px] rounded-xl bg-zinc-100/80 dark:bg-white/[0.06] px-2 py-1 flex items-center gap-1.5 min-w-0"
              >
                {renderAvatar(item.name, slotIdx, 'w-6 h-6 text-[10px]')}
                <span className="min-w-0 flex-1 text-xs font-semibold truncate">{item.name}</span>
                <div className="flex items-center shrink-0">
                  {pinned.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={slotIdx === 0}
                        onClick={() => handleMoveSlot(slotIdx, -1)}
                        aria-label={t('Сдвинуть влево')}
                        className="w-6 h-6 rounded-md grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={slotIdx === pinned.length - 1}
                        onClick={() => handleMoveSlot(slotIdx, 1)}
                        aria-label={t('Сдвинуть вправо')}
                        className="w-6 h-6 rounded-md grid place-items-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleUnpinSlot(item.id)}
                    aria-label={t('Открепить')}
                    title={t('Открепить')}
                    className="w-6 h-6 rounded-md grid place-items-center text-zinc-500 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Search + Add Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex-1 min-w-0 relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Поиск контакта или номера...')}
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-zinc-100 dark:bg-[#1a1d24] border border-zinc-200 dark:border-zinc-700/80 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[var(--accent-color)]"
            />
          </div>
          <button
            type="button"
            onClick={() => setAddFormOpen((v) => !v)}
            className={`h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer car-transition ${
              addFormOpen
                ? 'bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-white'
                : 'bg-zinc-100 dark:bg-[#333742] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
            <span>{t('Новый контакт')}</span>
          </button>
        </div>

        {/* Inline Add Contact Form */}
        {addFormOpen && (
          <form
            onSubmit={handleAddAndPin}
            className="rounded-xl bg-zinc-100/80 dark:bg-[#1b1e25] p-2 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('Имя контакта')}
              maxLength={64}
              className="min-w-0 w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm focus:outline-none focus:border-[var(--accent-color)]"
            />
            <input
              type="tel"
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              placeholder={t('Номер телефона')}
              maxLength={32}
              required
              className="min-w-0 w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#22252D] border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-color)]"
            />
            <button
              type="submit"
              disabled={!newNumber.trim()}
              className="h-9 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              {t('Добавить и закрепить')}
            </button>
          </form>
        )}

        {/* Contacts List */}
        <div className="flex-1 min-h-[140px] max-h-[260px] overflow-y-auto car-scroll px-0.5 py-0.5 space-y-1">
          {filteredContacts.length === 0 ? (
            <div className="py-6 text-center flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400">
              <p className="text-xs sm:text-sm font-medium">
                {availableContacts.length === 0
                  ? t('Список контактов пуст')
                  : t('Контакты не найдены')}
              </p>
              {availableContacts.length === 0 && !addFormOpen && (
                <button
                  type="button"
                  onClick={() => setAddFormOpen(true)}
                  className="h-9 px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                  {t('Добавить вручную')}
                </button>
              )}
            </div>
          ) : (
            filteredContacts.map((contact, idx) => {
              const selected = isContactPinned(contact);
              const limitReached = !selected && pinned.length >= MAX_PINNED_CONTACTS;
              return (
                <button
                  key={contact.id}
                  type="button"
                  disabled={limitReached}
                  onClick={() => handleTogglePin(contact)}
                  className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2.5 text-left car-transition ${
                    selected
                      ? 'bg-zinc-100/90 dark:bg-white/[0.08]'
                      : limitReached
                        ? 'opacity-45 cursor-not-allowed'
                        : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {renderAvatar(contact.name, idx, 'w-8 h-8 text-[11px]')}
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 truncate">
                        <span className="truncate">{contact.name}</span>
                        {contact.favorite && (
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
                        {contact.number}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${
                      selected
                        ? 'text-white'
                        : 'bg-zinc-100 dark:bg-[#333742] text-zinc-700 dark:text-zinc-200'
                    }`}
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--accent-color)',
                            color: 'var(--accent-contrast)',
                          }
                        : undefined
                    }
                  >
                    {selected ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{t('Закреплён')}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" />
                        <span>{t('Закрепить')}</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-700/70 shrink-0">
          {onOpenPhone ? (
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                onOpenPhone();
              }}
              className="h-9 px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer car-transition"
            >
              <Phone className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              <span>{t('Открыть телефон')}</span>
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer car-transition"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
          >
            {t('Готово')}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <section
        aria-label={t('Контакты')}
        className={`h-full md-card overflow-hidden flex flex-col justify-between relative ${
          isFull
            ? 'p-5 sm:p-7 gap-4'
            : isColumn
              ? isExpandedStyle
                ? 'p-4 gap-3'
                : 'p-3.5 gap-2.5'
              : isExpandedStyle
                ? 'p-3.5 gap-2'
                : 'px-3 pt-2.5 pb-2.5 gap-1.5'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 shrink-0 min-h-[26px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
            <span
              className={`font-semibold text-zinc-900 dark:text-zinc-100 truncate ${
                isFull ? 'text-base sm:text-lg' : 'text-xs'
              }`}
            >
              {t('Контакты')}
            </span>
            {pinned.length > 0 && (
              <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
                · {pinned.length}/{MAX_PINNED_CONTACTS}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={openPicker}
              title={t('Настроить контакты')}
              aria-label={t('Настроить контакты')}
              className={`rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#333742] car-transition cursor-pointer ${
                isFull ? 'h-8 px-2.5 rounded-xl' : 'w-7 h-7 justify-center'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {isFull && <span>{t('Настроить')}</span>}
            </button>
            <WidgetSizeButton size={size} onCycle={onCycleSize} />
          </div>
        </div>

        {/* Transient Dial Notice */}
        {notice && (
          <div
            role="status"
            className="shrink-0 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 px-2.5 py-1 text-[11px] font-medium truncate text-center"
          >
            {notice}
          </div>
        )}

        {/* Body */}
        {pinned.length === 0 ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2.5 px-2">
            <div
              className={`rounded-full bg-zinc-900/[0.05] dark:bg-white/[0.06] flex items-center justify-center text-[var(--accent-color)] ${
                isFull ? 'w-16 h-16' : isColumn ? 'w-12 h-12' : 'w-9 h-9'
              }`}
            >
              <UserPlus className={isFull ? 'w-7 h-7' : isColumn ? 'w-5 h-5' : 'w-4 h-4'} />
            </div>
            {(isFull || isColumn || isExpandedStyle) && (
              <p
                className={`text-zinc-500 dark:text-zinc-400 max-w-[240px] leading-snug ${
                  isFull ? 'text-sm' : 'text-xs'
                }`}
              >
                {t('Закрепите до 3 контактов для звонка в одно касание')}
              </p>
            )}
            <button
              type="button"
              onClick={openPicker}
              className={`rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] car-transition ${
                isFull
                  ? 'min-h-[48px] px-5 text-sm'
                  : 'min-h-[44px] px-4 text-xs'
              }`}
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('Закрепить контакт')}</span>
            </button>
          </div>
        ) : pinned.length === 1 ? (
          isFull || isColumn ? (
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-3 px-2">
              {renderAvatar(
                pinned[0].name,
                0,
                isFull ? 'w-24 h-24 text-3xl' : 'w-20 h-20 text-2xl',
              )}
              <div className="min-w-0 max-w-full">
                <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {t('Избранный контакт')}
                </div>
                <div
                  className={`font-bold text-zinc-900 dark:text-white truncate mt-0.5 ${
                    isFull ? 'text-2xl sm:text-3xl' : 'text-xl'
                  }`}
                >
                  {pinned[0].name}
                </div>
                <div
                  className={`font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-1 ${
                    isFull ? 'text-base' : 'text-sm'
                  }`}
                >
                  {pinned[0].number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCall(pinned[0])}
                aria-label={t('Позвонить: {}', pinned[0].name)}
                className={`rounded-2xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.97] car-transition shadow-sm ${
                  isFull
                    ? 'min-h-[52px] px-8 text-sm'
                    : 'min-h-[48px] w-full max-w-[220px] px-5 text-sm'
                }`}
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
              >
                <Phone className="w-4 h-4 shrink-0 fill-current" />
                <span>{t('Позвонить')}</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {renderAvatar(
                  pinned[0].name,
                  0,
                  isExpandedStyle ? 'w-14 h-14 text-lg' : 'w-12 h-12 text-base',
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 leading-none truncate">
                    {t('Избранный контакт')}
                  </div>
                  <div
                    className={`font-bold text-zinc-900 dark:text-white truncate mt-1 ${
                      isExpandedStyle ? 'text-lg' : 'text-base'
                    }`}
                  >
                    {pinned[0].name}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {pinned[0].number}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCall(pinned[0])}
                aria-label={t('Позвонить: {}', pinned[0].name)}
                title={t('Позвонить: {}', pinned[0].name)}
                className="min-w-[48px] min-h-[48px] px-4 rounded-2xl inline-flex items-center justify-center gap-1.5 font-semibold text-xs shrink-0 cursor-pointer active:scale-[0.96] car-transition shadow-sm"
                style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
              >
                <Phone className="w-4 h-4 shrink-0 fill-current" />
              </button>
            </div>
          )
        ) : pinned.length === 2 ? (
          isColumn ? (
            <div className="flex-1 min-h-0 grid grid-rows-2 gap-2.5">
              {pinned.map((contact, idx) => (
                <div
                  key={contact.id}
                  className="rounded-2xl bg-zinc-900/[0.04] dark:bg-white/[0.05] px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderAvatar(contact.name, idx, 'w-12 h-12 text-base')}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {contact.name}
                      </div>
                      <div className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {contact.number}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCall(contact)}
                    aria-label={t('Позвонить: {}', contact.name)}
                    className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.96] car-transition"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <Phone className="w-4 h-4 fill-current" />
                  </button>
                </div>
              ))}
            </div>
          ) : isFull ? (
            <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center max-w-3xl w-full mx-auto">
              {pinned.map((contact, idx) => (
                <div
                  key={contact.id}
                  className="rounded-3xl bg-zinc-900/[0.035] dark:bg-white/[0.045] p-6 flex flex-col items-center justify-center text-center gap-3"
                >
                  {renderAvatar(contact.name, idx, 'w-20 h-20 text-2xl')}
                  <div className="min-w-0 w-full">
                    <div className="text-lg font-bold text-zinc-900 dark:text-white truncate">
                      {contact.name}
                    </div>
                    <div className="text-sm font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {contact.number}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCall(contact)}
                    aria-label={t('Позвонить: {}', contact.name)}
                    className="min-h-[48px] w-full max-w-[200px] rounded-2xl font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.97] car-transition"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-contrast)',
                    }}
                  >
                    <Phone className="w-4 h-4 fill-current" />
                    <span>{t('Позвонить')}</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 min-h-0 grid grid-cols-2 gap-2">
              {pinned.map((contact, idx) => (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => handleCall(contact)}
                  aria-label={t('Позвонить: {}', contact.name)}
                  className="min-w-0 min-h-[44px] h-full rounded-2xl bg-zinc-900/[0.04] dark:bg-white/[0.05] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.09] px-2.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center cursor-pointer active:scale-[0.97] car-transition"
                >
                  {renderAvatar(
                    contact.name,
                    idx,
                    isExpandedStyle ? 'w-11 h-11 text-sm' : 'w-9 h-9 text-xs',
                  )}
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-full leading-tight">
                    {contact.name}
                  </span>
                  <span className="inline-flex items-center justify-center gap-1 text-[10px] font-mono-tabular text-zinc-500 dark:text-zinc-400 max-w-full leading-none">
                    <Phone className="w-3 h-3 text-zinc-900 dark:text-white shrink-0 fill-current" />
                    <span className="truncate">{contact.number}</span>
                  </span>
                </button>
              ))}
            </div>
          )
        ) : isColumn ? (
          <div className="flex-1 min-h-0 grid grid-rows-3 gap-2">
            {pinned.map((contact, idx) => (
              <div
                key={contact.id}
                className="rounded-2xl bg-zinc-900/[0.04] dark:bg-white/[0.05] px-3 py-2 flex items-center justify-between gap-2.5 min-w-0"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderAvatar(contact.name, idx, 'w-10 h-10 text-xs')}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {contact.name}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {contact.number}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCall(contact)}
                  aria-label={t('Позвонить: {}', contact.name)}
                  className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.96] car-transition"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Phone className="w-4 h-4 fill-current" />
                </button>
              </div>
            ))}
          </div>
        ) : isFull ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center max-w-4xl w-full mx-auto">
            {pinned.map((contact, idx) => (
              <div
                key={contact.id}
                className="rounded-3xl bg-zinc-900/[0.035] dark:bg-white/[0.045] p-5 flex flex-col items-center justify-center text-center gap-3"
              >
                {renderAvatar(contact.name, idx, 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl')}
                <div className="min-w-0 w-full">
                  <div className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white truncate">
                    {contact.name}
                  </div>
                  <div className="text-xs sm:text-sm font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {contact.number}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCall(contact)}
                  aria-label={t('Позвонить: {}', contact.name)}
                  className="min-h-[48px] w-full rounded-2xl font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.97] car-transition"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Phone className="w-4 h-4 fill-current" />
                  <span>{t('Позвонить')}</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-3 gap-1.5">
            {pinned.map((contact, idx) => (
              <button
                key={contact.id}
                type="button"
                onClick={() => handleCall(contact)}
                aria-label={t('Позвонить: {}', contact.name)}
                className="min-w-0 min-h-[44px] h-full rounded-2xl bg-zinc-900/[0.04] dark:bg-white/[0.05] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.09] px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center cursor-pointer active:scale-[0.97] car-transition"
              >
                {renderAvatar(
                  contact.name,
                  idx,
                  isExpandedStyle ? 'w-10 h-10 text-xs' : 'w-8 h-8 text-[11px]',
                )}
                <span className="text-[11px] sm:text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-full leading-tight">
                  {contact.name}
                </span>
                <span className="w-6 h-6 rounded-full bg-zinc-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center text-zinc-900 dark:text-white shrink-0">
                  <Phone className="w-3 h-3 fill-current" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {modalNode && (typeof document === 'undefined' ? modalNode : createPortal(modalNode, modalHostEl ?? document.body))}
    </>
  );
});
