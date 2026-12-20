// @vitest-environment jsdom
import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { PinnedContactItem } from '../../types/launcher';
import { CONTACTS_STORAGE_KEY } from '../../utils/phoneContacts';
import { setLanguage } from '../../utils/i18n';
import { sanitizeLauncherSettings } from '../../utils/validation';
import { ContactsWidget } from './ContactsWidget';

describe('ContactsWidget', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  afterEach(() => {
    delete (window as unknown as { MoonDriveBridge?: unknown }).MoonDriveBridge;
  });

  it('shows empty state and lets user add and pin contacts up to 3 max', () => {
    localStorage.setItem(
      CONTACTS_STORAGE_KEY,
      JSON.stringify([
        { id: 'c1', name: 'Анна', number: '+7 701 111 22 33', favorite: true },
        { id: 'c2', name: 'Максим', number: '+7 702 222 33 44', favorite: false },
        { id: 'c3', name: 'Офис', number: '+7 705 333 44 55', favorite: false },
        { id: 'c4', name: 'Сервис', number: '+7 707 444 55 66', favorite: false },
      ]),
    );

    function Harness() {
      const [pinned, setPinned] = useState<PinnedContactItem[]>([]);
      return (
        <ContactsWidget
          size="compact"
          pinnedContacts={pinned}
          onUpdatePinnedContacts={setPinned}
          onCycleSize={vi.fn()}
        />
      );
    }

    render(<Harness />);

    const region = screen.getByRole('region', { name: 'Контакты' });
    fireEvent.click(within(region).getByRole('button', { name: 'Закрепить контакт' }));

    const dialog = screen.getByRole('dialog', { name: 'Закреплённые контакты' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Анна/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Максим/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Офис/ }));

    // 4th contact is disabled once 3 slots are filled
    const fourthBtn = within(dialog).getByRole('button', { name: /Сервис/ });
    expect(fourthBtn).toBeDisabled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Готово' }));

    expect(within(region).getByText('· 3/3')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Позвонить: Анна' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Позвонить: Максим' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Позвонить: Офис' })).toBeInTheDocument();
  });

  it('renders 1 and 2 pinned contacts cleanly and dials via native bridge', () => {
    const dialMock = vi.fn(() => JSON.stringify({ status: 'success', message: 'Набор номера' }));
    (window as unknown as { MoonDriveBridge?: unknown }).MoonDriveBridge = {
      dial: dialMock,
    };

    const { rerender } = render(
      <ContactsWidget
        size="compact"
        pinnedContacts={[{ id: 'c1', name: 'Александр', number: '+7 777 123 45 67' }]}
        onUpdatePinnedContacts={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );

    const region = screen.getByRole('region', { name: 'Контакты' });
    expect(within(region).getByText('Избранный контакт')).toBeInTheDocument();
    expect(within(region).getByText('АЛ')).toBeInTheDocument();

    fireEvent.click(within(region).getByRole('button', { name: 'Позвонить: Александр' }));
    expect(dialMock).toHaveBeenCalledWith('+7 777 123 45 67');

    rerender(
      <ContactsWidget
        size="compact"
        pinnedContacts={[
          { id: 'c1', name: 'Александр', number: '+7 777 123 45 67' },
          { id: 'c2', name: 'Мама', number: '+7 701 999 88 77' },
        ]}
        onUpdatePinnedContacts={vi.fn()}
        onCycleSize={vi.fn()}
      />,
    );

    expect(within(region).getByText('· 2/3')).toBeInTheDocument();
    fireEvent.click(within(region).getByRole('button', { name: 'Позвонить: Мама' }));
    expect(dialMock).toHaveBeenCalledWith('+7 701 999 88 77');
  });

  it('adds a custom contact inline when contact list is empty and persists validation', () => {
    const onUpdatePinnedContacts = vi.fn();

    render(
      <ContactsWidget
        size="column"
        pinnedContacts={[]}
        onUpdatePinnedContacts={onUpdatePinnedContacts}
        onCycleSize={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Закрепить контакт' }));
    const dialog = screen.getByRole('dialog', { name: 'Закреплённые контакты' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить вручную' }));

    fireEvent.change(within(dialog).getByPlaceholderText('Имя контакта'), {
      target: { value: 'Дом' },
    });
    fireEvent.change(within(dialog).getByPlaceholderText('Номер телефона'), {
      target: { value: '+7 700 555 11 22' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Добавить и закрепить' }));

    expect(onUpdatePinnedContacts).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Дом', number: '+7 700 555 11 22' }),
    ]);

    const sanitized = sanitizeLauncherSettings(
      {
        launcherLayout: {
          ...DEFAULT_SETTINGS.launcherLayout,
          homeWidgets: ['media', 'clock_weather', 'contacts'],
          pinnedContacts: [
            { id: '1', name: 'Один', number: '+7 701 111 11 11' },
            { id: '2', name: 'Дубль', number: '+7 (701) 111-11-11' },
            { id: '3', name: 'Два', number: '+7 702 222 22 22' },
            { id: '4', name: 'Три', number: '+7 703 333 33 33' },
            { id: '5', name: 'Четыре', number: '+7 704 444 44 44' },
          ],
        },
      },
      DEFAULT_SETTINGS,
    );

    expect(sanitized.launcherLayout.homeWidgets).toContain('contacts');
    expect(sanitized.launcherLayout.pinnedContacts).toHaveLength(3);
    expect(sanitized.launcherLayout.pinnedContacts?.map((c) => c.name)).toEqual([
      'Один',
      'Два',
      'Три',
    ]);
  });
});
