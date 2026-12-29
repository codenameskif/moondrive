// @vitest-environment jsdom
import { expect,it,vi } from 'vitest';
import { subscribeHostForeground } from './useHostForeground';
it('one throwing listener cannot block another during lifecycle transitions',()=>{
 const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
 const a=subscribeHostForeground(()=>{throw Error('module failed');});
 const cb=vi.fn(),b=subscribeHostForeground(cb);
 window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground:false}}));
 window.dispatchEvent(new CustomEvent('moondrive:lifecycle',{detail:{foreground:true}}));
 expect(cb.mock.calls).toEqual([[true],[false],[true]]);
 a();b();warn.mockRestore();
});
