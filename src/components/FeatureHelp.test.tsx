// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { FeatureHelp } from './FeatureHelp';
import { guides } from './helpTopics';
import { ToggleCard } from './views/settings/secondary/ToggleCard';
import { LauncherOverlayContext } from './LauncherOverlayContext';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('provides explanations for every topic', () => {
  for (const translate of Object.values(guides)) {
    const [title, body, note] = translate();
    expect(title.length).toBeGreaterThan(3);
    expect(body.length).toBeGreaterThan(40);
    expect(note.length).toBeGreaterThan(30);
  }
});
it('opens independently of the switch and returns focus after Escape', () => {
  const onChange = vi.fn();
  render(<ToggleCard label="Test" help="ill" checked={false} disabled onChange={onChange} />);
  const btn = screen.getByRole('button');
  fireEvent.click(btn);
  expect(screen.getByRole('dialog').textContent).toContain('ILL');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(btn);
  expect(onChange).not.toHaveBeenCalled();
});
it('outside click, system Back and driving lock dismiss explanations without firing the parent', () => {
  const handler = vi.fn();
  const ui = (blocked: boolean) => (
    <LauncherOverlayContext.Provider
      value={{ frameEl: null, modalHostEl: null, dropdownHostEl: null, dropdownsBlocked: blocked }}
    >
      <div onClick={handler}>
        <FeatureHelp topic="dtc" />
      </div>
    </LauncherOverlayContext.Provider>
  );
  const view = render(ui(false));
  const btn = screen.getByRole('button');
  fireEvent.click(btn);
  fireEvent.click(screen.getByRole('dialog').parentElement!);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(btn);
  fireEvent.popState(window);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(btn);
  view.rerender(ui(true));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(handler).not.toHaveBeenCalled();
});
