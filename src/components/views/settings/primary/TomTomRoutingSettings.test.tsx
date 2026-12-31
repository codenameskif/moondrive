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

it.each(['ru','kk','en'] as const)('links the account site in the first step in %s',async lang=>{
  await setLanguage(lang);
  const openTomTomKeyGuide=vi.fn(()=>true);
  window.MoonDriveBridge={openTomTomKeyGuide} as NonNullable<typeof window.MoonDriveBridge>;
  try{
    const {container}=render(<TomTomRoutingSettings/>);
    const link=screen.getByRole('link',{name:'my.tomtom.com'});
    expect(link.getAttribute('href')).toBe('https://my.tomtom.com/');
    expect(container.querySelector('ol li:first-child a')).toBe(link);
    expect(container.querySelectorAll('a')).toHaveLength(1);
    fireEvent.click(link);
    expect(openTomTomKeyGuide).toHaveBeenCalledOnce();
    expect(container.querySelector('form button:first-of-type')?.getAttribute('type')).toBe('button');
    expect(container.querySelector('form button:nth-of-type(2)')?.getAttribute('type')).toBe('submit');
  }finally{delete window.MoonDriveBridge;}
});
it('tests the draft before saving, without changing the key automatically',async()=>{
  const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({routes:[{
    summary:{lengthInMeters:120,travelTimeInSeconds:17},
    guidance:{instructions:[{routeOffsetInMeters:0,point:{latitude:52.51,longitude:13.42},maneuver:'DEPART',message:'Depart'},{routeOffsetInMeters:120,point:{latitude:52.52,longitude:13.43},maneuver:'ARRIVE',message:'Arrive'}]},
    legs:[{points:[{latitude:52.51,longitude:13.42},{latitude:52.52,longitude:13.43}]}],
  }]})));
  render(<TomTomRoutingSettings/>);
  expect(screen.queryByText('Инструкция TomTom')).toBeNull();
  const check=screen.getByRole('button',{name:'Проверить подключение'});
  const save=screen.getByRole('button',{name:'Сохранить'});
  expect(check.nextElementSibling).toBe(save);
  fireEvent.change(screen.getByLabelText('API-ключ TomTom'),{target:{value:exampleKey}});
  fireEvent.click(check);
  await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('TomTom подключён'));
  expect(readTomTomKey()).toBeNull();
  expect(String(fetcher.mock.calls[0][0])).toContain(exampleKey);
  fireEvent.click(save);
  expect(readTomTomKey()).toBe(exampleKey);
});
