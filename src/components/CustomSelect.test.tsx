// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CustomSelect } from './CustomSelect';
import { LauncherOverlayContext } from './LauncherOverlayContext';
import { useAutoDrivingMode } from '../hooks/useAutoDrivingMode';

const options = [
  { value: 'KZT', label: 'Тенге', prefix: '₸' },
  { value: 'RUB', label: 'Рубль', prefix: '₽' },
  { value: 'UAH', label: 'Гривна', prefix: '₴' },
];

describe('dropdown lifecycle around full-screen driving mode', () => {
  it('dismisses the portaled currency list on automatic speed lock, blocks input and never reopens it on unlock', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onChange = vi.fn();
    function Harness({speed}: {speed: number}) {
      const {drivingScreenMode, handleUnlockDrivingScreen} = useAutoDrivingMode({
        activeScreen: 'settings', autoDrivingMode: true, drivingSpeedThreshold: 30, liveSpeedKmh: speed,
      });
      return <LauncherOverlayContext.Provider value={{frameEl: null, modalHostEl: null,
        dropdownHostEl: host, dropdownsBlocked: drivingScreenMode !== 'closed'}}>
        <CustomSelect value="KZT" options={options} ariaLabel="Валюта расчётов" onChange={onChange} />
        {drivingScreenMode !== 'closed' && <button onClick={handleUnlockDrivingScreen}>Unlock</button>}
      </LauncherOverlayContext.Provider>;
    }
    const {rerender, unmount} = render(<Harness speed={0}/>);
    try {
      const trigger=screen.getByRole('combobox', {name:'Валюта расчётов'});
      trigger.focus();
      fireEvent.click(trigger);
      expect(within(host).getByRole('listbox')).toBeInTheDocument();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      rerender(<Harness speed={92}/>);
      expect(screen.getByText('Unlock')).toBeInTheDocument();
      expect(within(host).queryByRole('listbox')).not.toBeInTheDocument();
      expect(trigger).toHaveAttribute('aria-expanded','false');
      expect(trigger).toBeDisabled();
      expect(trigger).not.toHaveFocus();
      fireEvent.keyDown(window,{key:'ArrowDown'});
      fireEvent.click(trigger);
      expect(onChange).not.toHaveBeenCalled();
      expect(within(host).queryByRole('listbox')).not.toBeInTheDocument();
      fireEvent.click(screen.getByText('Unlock'));
      expect(trigger).toBeEnabled();
      expect(trigger).toHaveAttribute('aria-expanded','false');
      expect(within(host).queryByRole('listbox')).not.toBeInTheDocument();
      fireEvent.click(trigger);
      expect(within(host).getByRole('listbox')).toBeInTheDocument();
      fireEvent.click(within(host).getByRole('option',{name:/Рубль/}));
      expect(onChange).toHaveBeenCalledExactlyOnceWith('RUB');
    } finally { unmount(); host.remove(); }
  });

  it('closes a menu even if the portal fell back to body, and permits normal keyboard selection after unblock', () => {
    const onChange=vi.fn();
    const props={value:'KZT', options, onChange, ariaLabel:'Валюта расчётов'};
    function Harness({blocked}:{blocked: boolean}) {
      return <LauncherOverlayContext.Provider value={{frameEl:null, modalHostEl:null,
        dropdownHostEl:null, dropdownsBlocked:blocked}}><CustomSelect {...props}/></LauncherOverlayContext.Provider>;
    }
    const {rerender}=render(<Harness blocked={false}/>);
    const trigger=screen.getByRole('combobox');
    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    rerender(<Harness blocked/>);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.keyDown(window,{key:'ArrowDown'});
    fireEvent.keyDown(window,{key:'Escape'});
    expect(onChange).not.toHaveBeenCalled();
    rerender(<Harness blocked={false}/>);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.click(trigger);
    fireEvent.keyDown(window,{key:'ArrowDown'});
    expect(onChange).toHaveBeenCalledExactlyOnceWith('RUB');
    fireEvent.keyDown(window,{key:'Escape'});
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
