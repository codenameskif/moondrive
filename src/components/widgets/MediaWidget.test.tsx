// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/defaults';
import type { MediaTrack } from '../../types/launcher';
import { setLanguage } from '../../utils/i18n';
import { MediaWidget } from './MediaWidget';

const TRACKS: MediaTrack[] = [
  {
    id: 't1',
    title: 'Night Drive',
    artist: 'Moonwave',
    album: 'Highway',
    durationSec: 215,
    source: 'local',
    coverTint: '#2563EB',
  },
  {
    id: 't2',
    title: 'Neon Horizon',
    artist: 'Solar Echo',
    album: 'Cruise',
    durationSec: 184,
    source: 'local',
    coverTint: '#7C3AED',
  },
];

function renderMediaWidget(overrides: Partial<React.ComponentProps<typeof MediaWidget>> = {}) {
  const props: React.ComponentProps<typeof MediaWidget> = {
    size: 'full',
    widgetStyle: 'compact',
    tracks: TRACKS,
    track: TRACKS[0],
    isPlaying: false,
    elapsedSec: 42,
    activeSource: 'local',
    fmFrequency: '101.5',
    fmPresets: [
      { freq: '101.5', name: 'Europa Plus' },
      { freq: '104.7', name: 'Energy FM' },
    ],
    audioSettings: DEFAULT_SETTINGS.audioSettings,
    isLiked: false,
    reduceMotion: true,
    onTogglePlay: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onSeek: vi.fn(),
    onToggleLike: vi.fn(),
    onSourceChange: vi.fn(),
    onSelectTrack: vi.fn(),
    onAddAudioFiles: vi.fn(),
    onAudioChange: vi.fn(),
    onOpenFullMedia: vi.fn(),
    onCycleSize: vi.fn(),
    ...overrides,
  };

  return { ...render(<MediaWidget {...props} />), props };
}

describe('MediaWidget', () => {
  beforeEach(() => {
    setLanguage('ru');
    if (typeof HTMLCanvasElement !== 'undefined') {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    }
  });

  it('renders compact horizontal layout cleanly without borders', () => {
    const { container } = renderMediaWidget({ size: 'compact', widgetStyle: 'expanded' });

    expect(screen.getByText('Night Drive')).toBeInTheDocument();
    expect(screen.getByText('Moonwave')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Воспроизвести' })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('border-white/');
    expect(container.innerHTML).not.toContain('ring-1');
    expect(container.innerHTML).not.toContain('ring-2');
  });

  it('uses asymmetric landscape split and single-row right toolbar in full mode', () => {
    const { container } = renderMediaWidget({ size: 'full', isStandaloneFullScreen: true });

    expect(container.innerHTML).toContain('md:grid-cols-[minmax(280px,42%)_minmax(0,1fr)]');
    expect(screen.getByRole('button', { name: 'На главную' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Список' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Визуал' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'DSP' })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('border-white/');
    expect(container.innerHTML).not.toContain('bg-zinc-50');
  });

  it('switches right panel to borderless tonal DSP groups and FM 2-column preset grid', () => {
    const { container, rerender, props } = renderMediaWidget({ size: 'full' });

    fireEvent.click(screen.getByRole('radio', { name: 'DSP' }));
    expect(screen.getByText('Баланс (Л / П)')).toBeInTheDocument();
    expect(container.innerHTML).toContain('bg-zinc-100/80');
    expect(container.innerHTML).not.toContain('border-t');

    rerender(<MediaWidget {...props} activeSource="fm" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Список' }));
    expect(screen.getByText('Europa Plus')).toBeInTheDocument();
    expect(screen.getByText('Energy FM')).toBeInTheDocument();
    expect(container.innerHTML).toContain('lg:grid-cols-2');
  });

  it('renders column mode with accessible source switcher and favorite control', () => {
    const { container, props } = renderMediaWidget({ size: 'column' });

    fireEvent.click(screen.getByRole('radio', { name: 'BT Audio' }));
    expect(props.onSourceChange).toHaveBeenCalledWith('bluetooth');
    expect(screen.getByRole('button', { name: 'В избранное' })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('border-white/');
  });
});
