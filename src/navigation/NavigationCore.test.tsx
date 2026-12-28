// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NavigationProvider, useNavigation } from './NavigationCore';
import type { GpsReading } from '../types/launcher';
import { clearActiveRouteDestination, saveActiveRouteDestination } from '../utils/mapNavigation';
import { computeMapRoutes, type MapRouteResult } from '../utils/mapRouting';
import type { ReactNode } from 'react';
vi.mock('../utils/mapRouting',async(importOriginal)=>({...await importOriginal<typeof import('../utils/mapRouting')>(),computeMapRoutes:vi.fn()}));
const gps:GpsReading={available:true,latitude:47,longitude:51,headingDeg:90,altitudeM:null,speedKmh:22,accuracyM:5,error:null};
const target={name:'Test destination',lat:47.005,lng:51.005};
const route:MapRouteResult={coords:[[47,51],[47.001,51.001],[47.005,51.005]],distanceMeters:700,durationMillis:60_000,nextManeuver:null,steps:[]};
describe('global navigation session',()=>{
 beforeEach(()=>{clearActiveRouteDestination();localStorage.removeItem('moondrive:navigation-progress:v1');vi.resetAllMocks();});
 it('restores real geometry without making a network request',async()=>{
   saveActiveRouteDestination(target,0,route);
   const wrapper=({children}:{children:ReactNode})=><NavigationProvider gps={gps} speedKmh={22} online={false} roadEnabled={false}>{children}</NavigationProvider>;
   const {result}=renderHook(()=>useNavigation(),{wrapper});
   expect(result.current?.activeRoute?.coords).toEqual(route.coords);
   expect(computeMapRoutes).not.toHaveBeenCalled();
 });
 it('waits for GPS instead of routing from fallback city',async()=>{
   const bad={...gps,available:false,latitude:null,longitude:null};
   const wrapper=({children}:{children:ReactNode})=><NavigationProvider gps={bad} speedKmh={null} roadEnabled={false}>{children}</NavigationProvider>;
   const {result}=renderHook(()=>useNavigation(),{wrapper});
   act(()=>result.current!.setDestination(target));
   await waitFor(()=>expect(result.current?.status).toBe('waiting'));
   expect(computeMapRoutes).not.toHaveBeenCalled();
 });
 it('aborts a superseded route and ignores its late response',async()=>{
   let finish:(r:MapRouteResult[])=>void=()=>{};
   vi.mocked(computeMapRoutes).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValueOnce([]);
   const wrapper=({children}:{children:ReactNode})=><NavigationProvider gps={gps} speedKmh={22} roadEnabled={false}>{children}</NavigationProvider>;
   const {result}=renderHook(()=>useNavigation(),{wrapper});
   act(()=>result.current!.setDestination(target));
   await waitFor(()=>expect(computeMapRoutes).toHaveBeenCalledTimes(1));
   act(()=>result.current!.setDestination({...target,lat:47.02}));
   await waitFor(()=>expect(computeMapRoutes).toHaveBeenCalledTimes(2));
   expect(vi.mocked(computeMapRoutes).mock.calls[0][4]?.signal?.aborted).toBe(true);
   await act(async()=>finish([route]));
   expect(result.current!.activeRoute).toBeNull();
 });
});
