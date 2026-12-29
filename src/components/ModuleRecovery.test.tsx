// @vitest-environment jsdom
import { act,render,screen } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
import { ModuleRecovery } from './ModuleRecovery';
import { clearAppErrorLog } from '../utils/errorLog';
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();clearAppErrorLog();});
it('remounts a failed module once, keeps siblings, and avoids retry loops',()=>{
  vi.useFakeTimers();
  vi.spyOn(console,'error').mockImplementation(()=>{});
  let failure=true,calls=0;
  function Broken(){calls++;if(failure)throw new Error('test failure');return <span>Recovered</span>;}
  const view=render(<><span>Dock</span><ModuleRecovery name="test" fallback={<span>Unavailable</span>}><Broken/></ModuleRecovery></>);
  expect(screen.getByText('Dock')).toBeTruthy();
  expect(screen.getByText('Unavailable')).toBeTruthy();
  failure=false;
  act(()=>vi.advanceTimersByTime(750));
  expect(screen.getByText('Recovered')).toBeTruthy();
  failure=true;view.rerender(<><span>Dock</span><ModuleRecovery name="test" fallback={<span>Unavailable</span>}><Broken/></ModuleRecovery></>);
  expect(screen.getByText('Unavailable')).toBeTruthy();
  const before=calls;act(()=>vi.advanceTimersByTime(10000));
  expect(calls).toBe(before);expect(screen.getByText('Dock')).toBeTruthy();
});
