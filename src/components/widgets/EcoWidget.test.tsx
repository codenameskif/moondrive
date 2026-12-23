// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EcoScoreSummary } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { EcoWidget } from './EcoWidget';

const SMOOTH_SUMMARY: EcoScoreSummary = {
  score: 92,
  style: 'smooth',
  harshAccelCount: 0,
  harshBrakeCount: 1,
  highRpmCount: 0,
  overspeedCount: 0,
  accelSmoothPct: 96,
  brakeSmoothPct: 88,
  currentAccelMs2: 0.4,
  peakAccelMs2: 1.8,
  peakBrakeMs2: -2.1,
  scoreHistory: [85, 88, 90, 92],
  sampleCount: 40,
  mode: 'obd',
  tip: 'Отличная плавность хода',
};

describe('EcoWidget', () => {
  beforeEach(() => {
    setLanguage('ru');
  });

  it('renders eco score and smooth metrics without ring borders in compact mode', () => {
    const onResetEco = vi.fn();
    const { container } = render(
      <EcoWidget
        size="compact"
        ecoSummary={SMOOTH_SUMMARY}
        rpm={1800}
        obdConnected
        speedKmh={62}
        speedUnit="kmh"
        onResetEco={onResetEco}
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText('92')).toBeInTheDocument();
    expect(screen.getByText('96%')).toBeInTheDocument();
    expect(screen.getByText('88%')).toBeInTheDocument();
    expect(screen.getByText('Отличная плавность хода')).toBeInTheDocument();
    expect(container.querySelector('.ring-1, .ring-2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить эко-рейтинг' }));
    expect(onResetEco).toHaveBeenCalledTimes(1);
  });

  it('renders 2x2 telemetry tiles and sparkline in column mode without ring borders', () => {
    const { container } = render(
      <EcoWidget
        size="column"
        ecoSummary={SMOOTH_SUMMARY}
        rpm={null}
        obdConnected={false}
        speedKmh={54}
        speedUnit="kmh"
        onCycleSize={vi.fn()}
      />,
    );

    expect(screen.getByText('/ 100')).toBeInTheDocument();
    expect(screen.getByText('54')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.querySelector('.ring-1, .ring-2')).toBeNull();
  });
});
