// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, EMPTY_TELEMETRY, INITIAL_CAN_STATUS } from '../data/defaults';
import { setLanguage } from '../utils/i18n';
import { sanitizeLauncherSettings } from '../utils/validation';
import { CAR_BRAND_LOGOS, CarBrandLogo } from './CarBrandLogo';
import { DriverBriefingBanner } from './widgets/DriverBriefingBanner';

describe('CarBrandLogo & startup greeting integration', () => {
  beforeEach(async () => {
    // Тест ищет русский текст приветствия, язык не должен зависеть от окружения
    await setLanguage('ru');
  });

  afterEach(() => {
    cleanup();
  });

  it('validates carBrandLogo in sanitizeLauncherSettings and falls back to none', () => {
    expect(sanitizeLauncherSettings({ carBrandLogo: 'toyota' }, DEFAULT_SETTINGS).carBrandLogo).toBe(
      'toyota',
    );
    expect(
      sanitizeLauncherSettings(
        { carBrandLogo: 'unknown-brand' as unknown as typeof DEFAULT_SETTINGS.carBrandLogo },
        DEFAULT_SETTINGS,
      ).carBrandLogo,
    ).toBe('none');
  });

  it('renders an svg emblem for every selectable brand', () => {
    for (const item of CAR_BRAND_LOGOS) {
      const { container, unmount } = render(<CarBrandLogo brand={item.id} />);
      expect(container.querySelector('svg')).not.toBeNull();
      unmount();
    }
  });

  it('displays the selected brand emblem during step 0 greeting and advances on click', () => {
    const onStartupDone = vi.fn();
    const { container } = render(
      <DriverBriefingBanner
        now={new Date('2026-12-21T09:00:00')}
        driverName="Алексей"
        carBrandLogo="bmw"
        telemetry={EMPTY_TELEMETRY}
        canStatus={INITIAL_CAN_STATUS}
        obdEvents={[]}
        weather={null}
        weatherLoading={false}
        weatherError={null}
        reduceMotion
        startupDone={false}
        onStartupDone={onStartupDone}
      />,
    );

    const banner = screen.getByRole('button', { name: /Приветствие: Доброе утро, Алексей/i });
    expect(banner).toBeInTheDocument();
    // BMW emblem uses a circle + two quadrant paths inside 48x48 viewBox
    const greetingSvg = container.querySelector('svg[viewBox="0 0 48 48"]');
    expect(greetingSvg).not.toBeNull();

    // Advance past greeting to systems check: emblem should no longer replace status icon
    fireEvent.click(banner);
    expect(container.querySelector('svg[viewBox="0 0 48 48"]')).toBeNull();
  });
});
