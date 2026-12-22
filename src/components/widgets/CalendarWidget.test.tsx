// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { setLanguage } from '../../utils/i18n';
import { CalendarWidget } from './CalendarWidget';

describe('CalendarWidget', () => {
  beforeEach(async () => {
    await setLanguage('ru');
  });

  it('renders current month grid, switches months, shows reminders, and opens calendar modal', () => {
    const onOpenCalendar = vi.fn();
    const now = new Date(2026, 11, 22); // Dec 22, 2026

    render(
      <CalendarWidget
        size="full"
        now={now}
        language="ru"
        calendarReminders={[
          {
            id: 'r1',
            dateIso: '2026-12-25',
            title: 'Осмотр ходовой',
            repeatYearly: false,
            createdAt: 1,
          },
        ]}
        onOpenCalendar={onOpenCalendar}
        onCycleSize={vi.fn()}
      />,
    );

    const section = screen.getByRole('region', { name: 'Календарь' });
    expect(within(section).getByText('Декабрь')).toBeInTheDocument();
    expect(within(section).getByText('Осмотр ходовой')).toBeInTheDocument();

    // Switch to next month
    fireEvent.click(within(section).getByRole('button', { name: 'Следующий месяц' }));
    expect(within(section).getByText('Январь')).toBeInTheDocument();
    expect(within(section).getByText('2027')).toBeInTheDocument();

    // Switch back to today
    fireEvent.click(within(section).getByRole('button', { name: 'Сегодня' }));
    expect(within(section).getByText('Декабрь')).toBeInTheDocument();

    // Open full calendar modal
    fireEvent.click(within(section).getByRole('button', { name: 'Открыть календарь' }));
    expect(onOpenCalendar).toHaveBeenCalledTimes(1);
  });
});
