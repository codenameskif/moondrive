// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdaptivePanel } from './AdaptivePanel';
import { DEFAULT_SETTINGS } from '../../../../data/defaults';
import { setLanguage } from '../../../../utils/i18n';
describe('Adaptive compact settings',()=>{
  it('only exposes a performance selector; actual dimensions are read-only in collapsed diagnostics',async()=>{
    await setLanguage('ru');
    const update=vi.fn();
    render(<AdaptivePanel settings={DEFAULT_SETTINGS} onUpdateSettings={update}/>);
    const select=screen.getByRole('combobox');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.queryByText('Разрешение интерфейса')).not.toBeInTheDocument();
    fireEvent.click(select);
    fireEvent.click(screen.getByRole('option',{name:'Lite'}));
    const updated=update.mock.calls[0][0](DEFAULT_SETTINGS);
    expect(updated.themeSettings.performanceMode).toBe('lite');
    expect(updated.launcherLayout).toEqual(DEFAULT_SETTINGS.launcherLayout);
    const details=screen.getByRole('button',{name:'Диагностика Adaptive'});
    expect(details).toHaveAttribute('aria-expanded','false');
    fireEvent.click(details);
    expect(screen.getByText('Разрешение интерфейса')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByRole('button',{name:'Сохранить отчёт'})).toBeInTheDocument();
    fireEvent.click(details);
    expect(screen.queryByText('Разрешение интерфейса')).not.toBeInTheDocument();
  });
});
