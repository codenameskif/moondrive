// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CockpitEditor, WorkspaceList, ControlCenter } from './CockpitUI';
import { defaultCockpitSettings } from '../../utils/cockpit';
import { setLanguage } from '../../utils/i18n';

describe('Cockpit UI',()=>{
  it('switches desktops in the workspace picker and filters quick actions',async()=>{
    await setLanguage('ru');
    const settings=defaultCockpitSettings(),select=vi.fn(),action=vi.fn();
    render(<WorkspaceList settings={settings} desktop={settings.desktops[0]} onSelect={select} onAction={action} actionAvailable={id=>id!=='settings'}/>);
    fireEvent.click(screen.getByRole('button',{name:'Navigation'}));expect(select).toHaveBeenCalledWith('navigation');
    expect(screen.queryByRole('button',{name:'Настройки'})).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Cockpit'})).toHaveAttribute('aria-pressed','true');
    fireEvent.click(screen.getByRole('button',{name:'Карты'}));expect(action).toHaveBeenCalledWith('navi');
  });
  it('duplicates, renames, edits and saves an independent desktop',async()=>{
    await setLanguage('ru');
    const settings=defaultCockpitSettings(),save=vi.fn();
    render(<CockpitEditor settings={settings} onSave={save} onClose={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button',{name:'Дублировать'}));
    fireEvent.change(screen.getByLabelText('Название рабочего стола'),{target:{value:'Мой стол'}});
    const preview=screen.getByLabelText('Сетка виджетов');
    fireEvent.click(within(preview).getByRole('button',{name:/Время и погода/}));
    fireEvent.change(screen.getByLabelText('Обменять местами'),{target:{value:'vehicle_metrics'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
    const saved=save.mock.calls[0][0];
    const custom=saved.desktops.find((d:{id:string})=>d.id===saved.activeDesktopId);
    expect(custom.name).toBe('Мой стол');
    expect(custom.placements.find((p:{widget:string})=>p.widget==='clock_weather').y).toBe(1);
    expect(settings.desktops[0].placements.find(p=>p.widget==='clock_weather')?.y).toBe(0);
  });
  it('changes tile preferences and supports cancelling via Escape',async()=>{
    await setLanguage('ru');
    const save=vi.fn(),close=vi.fn();
    render(<CockpitEditor settings={defaultCockpitSettings()} onSave={save} onClose={close}/>);
    fireEvent.click(screen.getByRole('button',{name:'Центр управления'}));
    const row=screen.getByText('Wi-Fi').closest('.cockpit-order-row')!;
    fireEvent.click(within(row as HTMLElement).getByRole('button',{name:'Удалить'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
    expect(save.mock.calls[0][0].controlTiles).not.toContain('wifi');
    fireEvent.keyDown(document,{key:'Escape'});expect(close).toHaveBeenCalledOnce();
  });
  it('controls only available actions and exposes actual slider values',async()=>{
    await setLanguage('ru');
    const volume=vi.fn(),brightness=vi.fn(),night=vi.fn(),close=vi.fn(),action=vi.fn();
    render(<ControlCenter tiles={[{id:'theme',active:false,onClick:night},{id:'obd',onClick:action,detail:'Не подключено'}]} onClose={close} onEdit={vi.fn()} editingAllowed volume={50} brightness={80} effectiveVolume={55} effectiveBrightness={70} onVolume={volume} onBrightness={brightness} muted={false} onMute={vi.fn()} playing={false} onPlay={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} workspace={{settings:defaultCockpitSettings(),desktop:defaultCockpitSettings().desktops[0],onSelect:vi.fn(),onAction:vi.fn(),actionAvailable:()=>true}} volumeNative={false} brightnessNative={false} autoBrightness={false}/>);
    const [vol,bright]=screen.getAllByRole('slider');
    fireEvent.change(vol,{target:{value:'45'}});expect(volume).toHaveBeenCalledWith(45);
    fireEvent.change(bright,{target:{value:'60'}});expect(brightness).toHaveBeenCalledWith(60);
    expect(screen.queryByRole('button',{name:/Wi-Fi/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Ночной режим'}));expect(night).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button',{name:'Закрыть'}));expect(close).toHaveBeenCalledOnce();
  });

  it('keeps the close action in the header on every page and hides edit while moving',async()=>{
    await setLanguage('ru');
    const close=vi.fn(),edit=vi.fn(),select=vi.fn();
    const settings=defaultCockpitSettings();
    render(<ControlCenter tiles={[]} onClose={close} onEdit={edit} editingAllowed={false} volume={50} brightness={80} effectiveVolume={50} effectiveBrightness={80} onVolume={vi.fn()} onBrightness={vi.fn()} muted={false} onMute={vi.fn()} playing={false} onPlay={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} volumeNative brightnessNative autoBrightness={false} workspace={{settings,desktop:settings.desktops[0],onSelect:select,onAction:vi.fn(),actionAvailable:()=>true}}/>);
    expect(screen.queryByRole('button',{name:'Настроить Cockpit'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Рабочие столы'}));
    expect(screen.getByRole('dialog',{name:'Рабочие столы'})).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Classic'}));expect(select).toHaveBeenCalledWith('classic');
    fireEvent.click(screen.getByRole('button',{name:'Назад'}));
    expect(screen.getAllByRole('slider')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button',{name:'Рабочие столы'}));
    fireEvent.click(screen.getByRole('button',{name:'Закрыть'}));expect(close).toHaveBeenCalledOnce();
  });
});
