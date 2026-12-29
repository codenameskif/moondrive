// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TomTomRoutingSettings } from './TomTomRoutingSettings';
import { readTomTomKey } from '../../../../utils/tomTomKey';
import { setLanguage } from '../../../../utils/i18n';
const exampleKey='sample-key-never-real';
beforeEach(async()=>{localStorage.clear();await setLanguage('ru');});
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();});
describe('TomTom key settings',()=>{
  it('saves, hides, restores and removes a key with no outgoing request',()=>{
    const fetcher=vi.spyOn(globalThis,'fetch');
    const view=render(<TomTomRoutingSettings/>);
    expect(screen.getByText('OSRM по умолчанию')).toBeTruthy();
    const input=screen.getByLabelText('API-ключ TomTom') as HTMLInputElement;
    expect(input.type).toBe('password');
    fireEvent.change(input,{target:{value:exampleKey}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
    expect(readTomTomKey()).toBe(exampleKey);
    expect(input.value).toBe('');
    view.unmount();
    render(<TomTomRoutingSettings/>);
    expect(screen.getByText('Ключ сохранён')).toBeTruthy();
    expect((screen.getByLabelText('API-ключ TomTom') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button',{name:'Удалить ключ'}));
    expect(readTomTomKey()).toBeNull();
    expect(screen.getByText('OSRM по умолчанию')).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects invalid input and shows authentication failure without leaking the submitted key',async()=>{
    const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('',{status:403}));
    render(<TomTomRoutingSettings/>);
    const input=screen.getByLabelText('API-ключ TomTom');
    fireEvent.change(input,{target:{value:'bad key'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
    expect(readTomTomKey()).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Проверьте формат API-ключа TomTom.');
    fireEvent.change(input,{target:{value:exampleKey}});
    fireEvent.click(screen.getByRole('button',{name:'Проверить подключение'}));
    await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('Ключ недействителен'));
    expect(screen.getByRole('status').textContent).not.toContain(exampleKey);
    expect(readTomTomKey()).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
