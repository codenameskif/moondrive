import {describe,expect,it} from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
describe('Legacy pre-module bootstrap',()=>{
  it('polyfills core runtime features without replacing existing native APIs',async()=>{
    const text=fs.readFileSync(new URL('../../public/legacy-runtime.js',import.meta.url),'utf8');
    const sandbox=vm.createContext({setTimeout,clearTimeout,setInterval,clearInterval,document:{hidden:false,createElement:()=>({noModule:true}),documentElement:{setAttribute:()=>{}}}});
    vm.runInContext('this.window=this; Object.fromEntries=undefined; Promise.allSettled=undefined; Array.prototype.flatMap=undefined; String.prototype.matchAll=undefined;',sandbox);
    vm.runInContext(text,sandbox);
    expect(vm.runInContext('JSON.stringify(Object.fromEntries([["a",1]]))',sandbox)).toBe('{"a":1}');
    expect(vm.runInContext('JSON.stringify([1,2].flatMap(function(x){return [x,x]}))',sandbox)).toBe('[1,1,2,2]');
    expect(vm.runInContext('Array.from("A1 B2".matchAll(/([A-Z])([0-9])/g)).length',sandbox)).toBe(2);
    const settled=await vm.runInContext('Promise.allSettled([Promise.resolve(1),Promise.reject("x")])',sandbox);
    expect(settled.map((x:{status:string})=>x.status)).toEqual(['fulfilled','rejected']);
    expect(vm.runInContext('typeof ResizeObserver',sandbox)).toBe('function');
  });
});
