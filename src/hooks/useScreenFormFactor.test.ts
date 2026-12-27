// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useScreenFormFactor } from './useScreenFormFactor';
describe('automatic screen sizing',()=>{
  it('reclassifies physical viewport after orientation and resize without imposing frame dimensions',async()=>{
    const width=window.innerWidth,height=window.innerHeight;
    const resize=(w:number,h:number)=>{
      Object.defineProperty(window,'innerWidth',{configurable:true,value:w});
      Object.defineProperty(window,'innerHeight',{configurable:true,value:h});
      window.dispatchEvent(new Event('resize'));
    };
    resize(800,480);
    const {result,unmount}=renderHook(useScreenFormFactor);
    try {
      expect(result.current).toEqual({formFactor:'standard',viewportWidth:800,viewportHeight:480});
      act(()=>resize(480,800));
      await waitFor(()=>expect(result.current).toEqual({formFactor:'portrait',viewportWidth:480,viewportHeight:800}));
      act(()=>resize(1280,480));
      await waitFor(()=>expect(result.current).toEqual({formFactor:'ultrawide',viewportWidth:1280,viewportHeight:480}));
    } finally {unmount();resize(width,height);}
  });
});
