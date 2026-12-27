// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCockpitAutoSwitch } from './useCockpitAutoSwitch';
describe('Cockpit automatic desktop switching',()=>{
  afterEach(()=>vi.useRealTimers());
  it('waits for stable context, does not override manual choice repeatedly and pauses during overlays',()=>{
    vi.useFakeTimers();
    const onSelect=vi.fn();
    const {rerender}=renderHook(({speed,blocked,enabled}:{speed:number|null;blocked:boolean;enabled:boolean})=>useCockpitAutoSwitch(enabled,blocked,speed,onSelect),{initialProps:{speed:0 as number|null,blocked:false,enabled:true}});
    act(()=>vi.advanceTimersByTime(7999));expect(onSelect).not.toHaveBeenCalled();
    act(()=>vi.advanceTimersByTime(1));expect(onSelect).toHaveBeenLastCalledWith('minimal');
    rerender({speed:2,blocked:false,enabled:true});act(()=>vi.advanceTimersByTime(10000));expect(onSelect).toHaveBeenCalledTimes(1);
    rerender({speed:78,blocked:true,enabled:true});act(()=>vi.advanceTimersByTime(10000));expect(onSelect).toHaveBeenCalledTimes(1);
    rerender({speed:78,blocked:false,enabled:true});act(()=>vi.advanceTimersByTime(7999));
    rerender({speed:null,blocked:false,enabled:true});act(()=>vi.advanceTimersByTime(10000));expect(onSelect).toHaveBeenCalledTimes(1);
    rerender({speed:78,blocked:false,enabled:true});act(()=>vi.advanceTimersByTime(8000));expect(onSelect).toHaveBeenLastCalledWith('navigation');
  });
});
