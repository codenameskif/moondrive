// @vitest-environment jsdom
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../utils/i18n';
import { CONTACTS_STORAGE_KEY } from '../utils/phoneContacts';
import { IncomingCallHud } from './IncomingCallHud';

describe('IncomingCallHud', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    localStorage.clear();
  });

  afterEach(() => {
    delete (window as unknown as { MoonDriveBridge?: unknown }).MoonDriveBridge;
    vi.useRealTimers();
  });

  it('shows incoming call banner, resolves contact name from book, answers and ends via native bridge', () => {
    vi.useFakeTimers();
    localStorage.setItem(
      CONTACTS_STORAGE_KEY,
      JSON.stringify([{ id: 'c1', name: 'Амина', number: '+7 777 833 22 11', favorite: true }]),
    );

    const answerMock = vi.fn(() => JSON.stringify({ status: 'success', message: 'Вызов принят' }));
    const endMock = vi.fn(() => JSON.stringify({ status: 'success', message: 'Вызов завершён' }));

    (window as unknown as { MoonDriveBridge?: unknown }).MoonDriveBridge = {
      getPhoneState: () => JSON.stringify({ state: 'idle' }),
      answerCall: answerMock,
      endCall: endMock,
    };

    render(<IncomingCallHud />);

    expect(screen.queryByRole('region', { name: 'Входящий вызов' })).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('moondrive:phone', {
          detail: { state: 'ringing', number: '+7 777 833 22 11' },
        }),
      );
    });

    const region = screen.getByRole('region', { name: 'Входящий вызов' });
    expect(region).toBeInTheDocument();
    expect(screen.getByText('Амина')).toBeInTheDocument();
    expect(screen.getByText('+7 777 833 22 11')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ответить' }));
    expect(answerMock).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('region', { name: 'Разговор HFP' })).toBeInTheDocument();
    expect(screen.getByText('00:00')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('00:03')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Завершить вызов' }));
    expect(endMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('reads initial ringing state on mount, shows error notice on bridge rejection, and suppresses on phone screen', () => {
    const endMock = vi.fn(() =>
      JSON.stringify({ status: 'rejected', reason: 'Нет разрешения CALL_PHONE' }),
    );
    (window as unknown as { MoonDriveBridge?: unknown }).MoonDriveBridge = {
      getPhoneState: () =>
        JSON.stringify({ state: 'ringing', name: 'Александр', number: '+7 701 123 45 67' }),
      endCall: endMock,
    };

    const { rerender } = render(<IncomingCallHud suppressForPhoneScreen={false} />);

    expect(screen.getByRole('region', { name: 'Входящий вызов' })).toBeInTheDocument();
    expect(screen.getByText('Александр')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Завершить вызов' }));
    expect(screen.getByText('Нет разрешения CALL_PHONE')).toBeInTheDocument();

    // Suppress when viewing Phone screen directly
    rerender(<IncomingCallHud suppressForPhoneScreen={true} />);
    expect(screen.queryByRole('region', { name: 'Входящий вызов' })).not.toBeInTheDocument();
  });
});
