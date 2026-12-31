// @vitest-environment jsdom
import {expect,it,vi,afterEach} from 'vitest';
import {cleanup,render,screen,fireEvent,act} from '@testing-library/react';
import {AndroidTile,tileBounds} from './AndroidTile';

afterEach(()=>{cleanup();vi.unstubAllGlobals()});
it('refuses clipped or obscured surfaces',()=>{
  const el=document.createElement('div');
  const bounds=vi.spyOn(el,'getBoundingClientRect').mockReturnValue(new DOMRect(15,10,200,120));
  const hit=vi.fn(():HTMLElement=>el);
  Object.defineProperty(document,'elementFromPoint',{configurable:true,value:hit});
  expect(tileBounds(el)?.l).toBeCloseTo(15/innerWidth);
  hit.mockReturnValueOnce(document.body);
  expect(tileBounds(el)).toBeNull();
  bounds.mockReturnValue(new DOMRect(-2,10,200,120));
  expect(tileBounds(el)).toBeNull();
  Reflect.deleteProperty(document,'elementFromPoint');
});
it('routes only its slot to the native chooser and detaches on edit',()=>{
  const panel=vi.fn(()=>true);
  vi.stubGlobal('MoonDriveBridge',{cockpitPanel:panel});
  const node=(editing:boolean)=><AndroidTile slot={2} editing={editing} full={false} expand={()=>{}}/>;
  const ui=render(node(false));
  fireEvent.click(screen.getByText('Виджеты Android'));
  expect(panel).toHaveBeenCalledWith('widgets',2,expect.any(String));
  act(()=>{window.dispatchEvent(new CustomEvent('moondrive:panel',{detail:{slot:1,mode:'fallback',label:'Other'}}))});
  expect(screen.queryByText('Other')).toBeNull();
  act(()=>{window.dispatchEvent(new CustomEvent('moondrive:panel',{detail:{slot:2,mode:'fallback',label:'Selected',app:true,window:true,launch:true}}))});
  fireEvent.click(screen.getByText('В окне'));
  expect(panel).toHaveBeenCalledWith('window',2,expect.any(String));
  ui.rerender(node(true));
  expect(panel).toHaveBeenCalledWith('hide',2,'{}');
});
