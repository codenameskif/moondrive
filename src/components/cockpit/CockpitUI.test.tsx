// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CockpitEditor, CockpitToolbar, ControlCenter } from './CockpitUI';
import { defaultCockpitSettings } from '../../utils/cockpit';
import { setLanguage } from '../../utils/i18n';

describe('Cockpit UI',()=>{
  it('switches tabs, exposes quick actions and disables editor in motion',async()=>{
    await setLanguage('ru');
    const settings=defaultCockpitSettings(),select=vi.fn(),edit=vi.fn(),control=vi.fn(),action=vi.fn();
    render(<CockpitToolbar settings={settings} desktop={settings.desktops[0]} onSelect={select} onEdit={edit} onControl={control} onAction={action} actionAvailable={()=>true} editingAllowed={false}/>);
    fireEvent.click(screen.getByRole('button',{name:'Navigation'}));expect(select).toHaveBeenCalledWith('navigation');
    expect(screen.getByRole('button',{name:'Настроить Cockpit'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button',{name:'Центр управления'}));expect(control).toHaveBeenCalledOnce();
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
    render(<ControlCenter tiles={[{id:'theme',active:false,onClick:night},{id:'obd',onClick:action,detail:'Не подключено'}]} onClose={close} onEdit={vi.fn()} editingAllowed volume={50} brightness={80} effectiveVolume={55} effectiveBrightness={70} onVolume={volume} onBrightness={brightness} muted={false} onMute={vi.fn()} playing={false} onPlay={vi.fn()} onPrev={vi.fn()} onNext={vi.fn()} native={false} volumeNative={false} brightnessNative={false} autoBrightness={false}/>);
    const [vol,bright]=screen.getAllByRole('slider');
    fireEvent.change(vol,{target:{value:'45'}});expect(volume).toHaveBeenCalledWith(45);
    fireEvent.change(bright,{target:{value:'60'}});expect(brightness).toHaveBeenCalledWith(60);
    expect(screen.queryByRole('button',{name:/Wi-Fi/})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Ночной режим'}));expect(night).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));expect(close).toHaveBeenCalledOnce();
  });
});
