// @vitest-environment jsdom
import { render, fireEvent } from '@testing-library/react';
import { it,expect,vi } from 'vitest';
import { DEFAULT_SETTINGS,EMPTY_TELEMETRY } from '../../data/defaults';
import type {HomeViewProps} from '../views/HomeView';
import type {StatusBarSettings} from '../../types/launcher';
import {Status} from './Status';

function setup(overrides:Partial<StatusBarSettings>,online=false){
  const onOpenCalendar=vi.fn();
  const p={now:new Date(2027,0,1,15,30),language:'ru',timeFormat:'24',onOpenCalendar,
    vehicleSettings:DEFAULT_SETTINGS.vehicleSettings,telemetry:EMPTY_TELEMETRY,
    weather:{temperatureC:12,locationLabel:'Атырау'},hardwareModules:{bluetoothEnabled:false},
    workspace:{status:true,bar:{...DEFAULT_SETTINGS.statusBarSettings,hiddenIcons:[],...overrides},
      network:{online,connectionType:'wifi',effectiveType:'4g'}}} as unknown as HomeViewProps;
  const {container}=render(<Status p={p}/>);
  const icons=Array.from(container.querySelectorAll('[data-icon]'),el=>el.getAttribute('data-icon'));
  return {container,icons,onOpenCalendar};
}
it('omits the capsule with the clock, date and all icons off',()=>{
  expect(setup({hiddenIcons:DEFAULT_SETTINGS.statusBarSettings.iconOrder}).container.firstChild).toBeNull();
});
it('hides inactive radios while preserving the configured order',()=>{
  expect(setup({iconOrder:['bt','wifi','theme','fuel'],showOnlyActive:true},true).icons).toEqual(['wifi','theme','fuel']);
});
it('keeps disabled icons visible only when requested',()=>{
  expect(setup({iconOrder:['wifi','theme','bt'],showOnlyActive:false}).icons).toEqual(['wifi','theme','bt']);
});
it('respects per-icon exclusions, style and city preference',()=>{
  const {icons,container}=setup({iconOrder:['theme','weather','bt'],hiddenIcons:['theme'],showCityInWeather:true,style:'classic'});
  expect(icons).toEqual(['weather','bt']);
  expect(container.querySelector('.ws-status')).toHaveAttribute('data-style','classic');
  expect(container.textContent).toContain('Атырау');
});
it.each([false,true])('honours calendar action %s',(enable)=>{
  const {container,onOpenCalendar}=setup({showClock:true,openCalendarOnClockClick:enable});
  const clock=container.querySelector('.ws-time')!;
  expect(clock.textContent).toContain('15:30');
  fireEvent.click(clock);
  expect(onOpenCalendar).toHaveBeenCalledTimes(enable?1:0);
});
it('renders seconds in the small clock',()=>{
  expect(setup({showClock:true,showSeconds:true}).container.querySelector('.ws-time')?.textContent).toMatch(/\d\d:\d\d:\d\d/);
});
