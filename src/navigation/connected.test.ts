// @vitest-environment jsdom
import {expect,it,vi,afterEach} from 'vitest';
import {renderHook,act,cleanup} from '@testing-library/react';
import {decodeShare,parseNotice,useExternalTurn,useIncomingRoute} from './connected';
afterEach(()=>{cleanup();vi.useRealTimers();delete window.MoonDriveBridge});
it.each([
  ['geo:0,0?q=51.1,71.2(Test)',51.1,71.2],
  ['google.navigation:q=51,70',51,70],
  ['https://2gis.kz/astana/geo/71.4,51.2',51.2,71.4],
  ['https://yandex.kz/maps/?pt=71,51,pm2',51,71],
  ['Place\nhttps://www.google.com/maps/search/?api=1&query=51%2C71',51,71],
])('coordinates %s',(url,lat,lng)=>expect(decodeShare(url)).toMatchObject({lat,lng}));
it.each(['https://www.google.com/maps/dir/?destination=51,71&waypoints=45,60%7C46,61',
  'https://yandex.ru/maps/?rtext=~45,60~46,61~51,71',
  'https://2gis.kz/route/?points=0,0|60,45|61,46|71,51',
  'https://www.google.com/maps/dir/0,0/45,60/46,61/51,71/'])('via order %s',url=>{
  expect(decodeShare(url)).toMatchObject({lat:51,lng:71,waypoints:[{lat:45,lng:60},{lat:46,lng:61}]})
});
it('rejects spoofed hosts and invalid coordinates',()=>{
  for(const url of ['https://maps.google.com.evil.org/maps?q=1,2','javascript:alert(1)','geo:93,50','https://maps.app.goo.gl/xyz','https://yandex.kz/maps/?ll=1,2'])expect(decodeShare(url)).toBeNull();
  expect(decodeShare('ул. Абая, 15')).toBe('ул. Абая, 15');
});
it('opens only after native selection',()=>{
  const select=vi.fn(),chooseRoute=vi.fn(()=>true);
  window.MoonDriveBridge={takeNavigation:()=> 'geo:51,71',chooseRoute};
  renderHook(()=>useIncomingRoute(true,{current:null},select));
  expect(select).not.toHaveBeenCalled();
  const id=(chooseRoute.mock.calls as unknown as number[][])[0][0];
  act(()=>window.dispatchEvent(new CustomEvent('moondrive:choice',{detail:{index:0,id}})));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({lat:51,lng:71}));
});
it('keeps ETA, street and correct turn, clears on removal',()=>{
  vi.useFakeTimers();
  const row={pkg:'ru.yandex.yandexmaps',lines:['Через 300 м поверните направо','улица Абая','15 мин · 8 км · 12:05']};
  const bridge={externalGuidance:()=>JSON.stringify([row])};
  window.MoonDriveBridge=bridge;
  const {result}=renderHook(()=>useExternalTurn(true));
  expect(result.current).toMatchObject({maneuver:{modifier:'right',distanceMeters:300},street:'улица Абая',eta:'12:05',metrics:'15 мин · 8 км'});
  bridge.externalGuidance=()=>'[]';act(()=>vi.advanceTimersByTime(1600));expect(result.current).toBeNull();
});
it('does not guess turns',()=>{
  expect(parseNotice({pkg:'maps',lines:['15 мин · 8 км · 12:05']})).toBeNull();
  expect(parseNotice({pkg:'maps',lines:['1.2 km · Turn left','Park Lane']})).toMatchObject({maneuver:{modifier:'left',distanceMeters:1200}});
});
it('keeps first turn when another maneuver follows',()=>{
  expect(parseNotice({pkg:'maps',lines:['100 м налево, затем направо']})).toMatchObject({maneuver:{modifier:'left'}});
});
it('accepts 2GIS direction points in longitude-first order',()=>{
  expect(decodeShare('https://2gis.kz/astana/directions/points/|70,50|71,51')).toMatchObject({lat:51,lng:71,waypoints:[{lat:50,lng:70}]});
});
