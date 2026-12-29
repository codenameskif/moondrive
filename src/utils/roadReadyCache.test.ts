import { describe, expect,it } from 'vitest';
import { allowLiveCache,liveCacheFresh,liveCacheHeaders,liveTileLimit,validTileJson,usableCachedResponse } from './roadReadyCache';
describe('RoadReady live cache policy',()=>{
  it('budgets weak, low-storage and powerful devices independently',()=>{
    expect(liveTileLimit(2048,8000)).toBe(320);
    expect(liveTileLimit(8192,150)).toBe(180);
    expect(liveTileLimit(4096,1000,true)).toBe(320);
    expect(liveTileLimit(8192,2000)).toBe(1100);
  });
  it.each(['no-store','private','public, no-cache','public, max-age=0','must-revalidate'])('does not persist restricted responses: %s',control=>{
    expect(allowLiveCache(new Headers({'cache-control':control}),500)).toBe(false);
  });
  it('rejects HTML, oversized, empty and failed tiles',()=>{
    expect(allowLiveCache(new Headers({'content-type':'text/html'}),50)).toBe(false);
    expect(allowLiveCache(new Headers(),5*1024*1024)).toBe(false);
    expect(allowLiveCache(new Headers(),0)).toBe(false);
    expect(usableCachedResponse(new Response('error',{status:503}))).toBe(false);
  });
  it('expires using HTTP max-age and Age, without future timestamps',()=>{
    const h=liveCacheHeaders(new Headers({'cache-control':'public, max-age=60','age':'10'}),1000);
    expect(liveCacheFresh(h,50_000)).toBe(true);
    expect(liveCacheFresh(h,51_000)).toBe(false);
    expect(liveCacheFresh(h,999)).toBe(false);
    expect(liveCacheFresh(new Headers(),1000)).toBe(false);
  });
  it('rejects corrupted or executable TileJSON templates',()=>{
    expect(validTileJson({tiles:['https://tiles.openfreemap.org/a/{z}/{x}/{y}.pbf']})).toBe(true);
    expect(validTileJson({tiles:['javascript:{z}/{x}/{y}']})).toBe(false);
    expect(validTileJson({tiles:[]})).toBe(false);
    expect(validTileJson({tiles:['https://example.com/{z}']})).toBe(false);
  });
});
