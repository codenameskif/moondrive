// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveScreen } from '../types/launcher';
import { ScreenTransition } from './ScreenTransition';

const ORDER: ActiveScreen[] = ['home', 'media', 'phone', 'apps', 'settings', 'checklist', 'weather'];

describe('ScreenTransition', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders initial screen without transition classes or exiting layer', () => {
    const { container } = render(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion={false}>
        <div>Home screen</div>
      </ScreenTransition>,
    );

    expect(screen.getByText('Home screen')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector('.md-screen-enter-forward')).toBeNull();
  });

  it('transitions home -> settings forward without remounting the exiting screen and cleans up', () => {
    let homeMounts = 0;
    const HomeMock = () => {
      useEffect(() => {
        homeMounts += 1;
      }, []);
      return <div>Home screen</div>;
    };

    const { container, rerender } = render(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion={false}>
        <HomeMock />
      </ScreenTransition>,
    );
    expect(homeMounts).toBe(1);

    rerender(
      <ScreenTransition activeScreen="settings" screenOrder={ORDER} reduceMotion={false}>
        <div>Settings screen</div>
      </ScreenTransition>,
    );

    // Exiting home screen stays mounted in place (no remount) while fading out
    expect(homeMounts).toBe(1);
    expect(container.querySelector('.md-screen-exit-forward')).not.toBeNull();
    expect(container.querySelector('.md-screen-enter-forward')).not.toBeNull();
    expect(screen.getByText('Settings screen')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(330);
    });
    expect(container.querySelector('.md-screen-exit-forward')).toBeNull();
    expect(container.querySelector('.md-screen-enter-forward')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(190);
    });
    expect(container.querySelector('.md-screen-enter-forward')).toBeNull();
  });

  it('uses backward direction when returning home or moving left in dock order', () => {
    const { container, rerender } = render(
      <ScreenTransition activeScreen="settings" screenOrder={ORDER} reduceMotion={false}>
        <div>Settings screen</div>
      </ScreenTransition>,
    );

    rerender(
      <ScreenTransition activeScreen="phone" screenOrder={ORDER} reduceMotion={false}>
        <div>Phone screen</div>
      </ScreenTransition>,
    );
    expect(container.querySelector('.md-screen-enter-backward')).not.toBeNull();
    expect(container.querySelector('.md-screen-exit-backward')).not.toBeNull();

    rerender(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion={false}>
        <div>Home screen</div>
      </ScreenTransition>,
    );
    expect(container.querySelector('.md-screen-enter-backward')).not.toBeNull();
  });

  it('uses lift direction from home to weather', () => {
    const { container, rerender } = render(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion={false}>
        <div>Home screen</div>
      </ScreenTransition>,
    );

    rerender(
      <ScreenTransition activeScreen="weather" screenOrder={ORDER} reduceMotion={false}>
        <div>Weather screen</div>
      </ScreenTransition>,
    );
    expect(container.querySelector('.md-screen-enter-lift')).not.toBeNull();
    expect(container.querySelector('.md-screen-exit-lift')).not.toBeNull();
  });

  it('skips exit layer and spring classes when reduceMotion is true', () => {
    const { container, rerender } = render(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion>
        <div>Home screen</div>
      </ScreenTransition>,
    );

    rerender(
      <ScreenTransition activeScreen="apps" screenOrder={ORDER} reduceMotion>
        <div>Apps screen</div>
      </ScreenTransition>,
    );

    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector('.md-screen-enter-forward')).toBeNull();
    expect(screen.getByText('Apps screen')).toBeInTheDocument();
  });

  it('keeps at most one exiting layer on rapid screen changes', () => {
    const { container, rerender } = render(
      <ScreenTransition activeScreen="home" screenOrder={ORDER} reduceMotion={false}>
        <div>Home</div>
      </ScreenTransition>,
    );

    rerender(
      <ScreenTransition activeScreen="apps" screenOrder={ORDER} reduceMotion={false}>
        <div>Apps</div>
      </ScreenTransition>,
    );
    rerender(
      <ScreenTransition activeScreen="settings" screenOrder={ORDER} reduceMotion={false}>
        <div>Settings</div>
      </ScreenTransition>,
    );

    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    expect(screen.getByText('Apps')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.queryByText('Home')).toBeNull();
  });

  it('animates sub-view switches when transitionKey changes within the same screen', () => {
    const { container, rerender } = render(
      <ScreenTransition
        activeScreen="apps"
        transitionKey="apps:none"
        screenOrder={ORDER}
        reduceMotion={false}
      >
        <div>Apps grid</div>
      </ScreenTransition>,
    );

    rerender(
      <ScreenTransition
        activeScreen="apps"
        transitionKey="apps:obd"
        screenOrder={ORDER}
        reduceMotion={false}
      >
        <div>OBD console</div>
      </ScreenTransition>,
    );
    expect(container.querySelector('.md-screen-enter-forward')).not.toBeNull();
    expect(container.querySelector('.md-screen-exit-forward')).not.toBeNull();
    expect(screen.getByText('OBD console')).toBeInTheDocument();

    rerender(
      <ScreenTransition
        activeScreen="apps"
        transitionKey="apps:none"
        screenOrder={ORDER}
        reduceMotion={false}
      >
        <div>Apps grid</div>
      </ScreenTransition>,
    );
    expect(container.querySelector('.md-screen-enter-backward')).not.toBeNull();
    expect(container.querySelector('.md-screen-exit-backward')).not.toBeNull();
  });
});
