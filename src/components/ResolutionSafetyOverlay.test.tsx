// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../utils/i18n';
import {
  RESOLUTION_CONFIRM_SECONDS,
  ResolutionSafetyOverlay,
} from './ResolutionSafetyOverlay';

describe('ResolutionSafetyOverlay', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await setLanguage('ru');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-reverts after countdown expires if user does not confirm', () => {
    const onRevert = vi.fn();
    const onConfirmKeep = vi.fn();

    render(
      <ResolutionSafetyOverlay
        currentPreset="768x1024"
        pendingRevertFrom="auto"
        onConfirmKeep={onConfirmKeep}
        onRevert={onRevert}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Сохранить это разрешение?' })).toBeInTheDocument();
    expect(screen.getByText(/768 × 1024/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(RESOLUTION_CONFIRM_SECONDS * 1000);
    });

    expect(onRevert).toHaveBeenCalledTimes(1);
    expect(onConfirmKeep).not.toHaveBeenCalled();
  });

  it('confirms keeping resolution and renders nothing after confirmation', () => {
    const onConfirmKeep = vi.fn();

    const { rerender, container } = render(
      <ResolutionSafetyOverlay
        currentPreset="768x1024"
        pendingRevertFrom="auto"
        onConfirmKeep={onConfirmKeep}
        onRevert={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Оставить' }));
    expect(onConfirmKeep).toHaveBeenCalledTimes(1);

    rerender(
      <ResolutionSafetyOverlay
        currentPreset="768x1024"
        pendingRevertFrom={null}
        onConfirmKeep={onConfirmKeep}
        onRevert={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});
