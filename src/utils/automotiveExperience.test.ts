// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { remainingRouteDuration, normalizeLocalAddress, validDeviationObservation } from '../navigation/experienceRouting';
import type { MapRouteResult } from './mapRouting';
import { freezeFrameBytes, freezeFrameCode } from './freezeFrame';
import { parseNativeMusicTrack, parseNativeMusicState, readMusicPrefs, MUSIC_PREFS } from './nativeMusic';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { persistProfile, recoverProfile, PROFILE_KEY, PROFILE_INTEGRITY_KEY } from './profileRecovery';
import { initialAdaptiveState, normalizeDevicePerformance } from './adaptive';
import { hasLiveCacheStoragePressure, setLiveCacheStoragePressure } from './resourceBudget';

describe('Automotive Experience regression checks',()=>{
  beforeEach(()=>{localStorage.clear();setLiveCacheStoragePressure(false);});
  it('interpolates ETA from actual maneuver offsets instead of assuming constant speed',()=>{
    const route={distanceMeters:1000,durationMillis:100000,steps:[{cumDistanceM:200,cumDurationMs:60000}]} as MapRouteResult;
    expect(remainingRouteDuration(route,100)).toBe(70000);
    expect(remainingRouteDuration(route,600)).toBe(20000);
    expect(remainingRouteDuration(route,1000)).toBe(0);
    expect(remainingRouteDuration({...route,steps:[]},200)).toBe(80000);
  });
  it('rejects stale GPS and very inaccurate deviation observations',()=>{
    expect(validDeviationObservation(10,1000,50)).toBe(true);
    expect(validDeviationObservation(70,1000,50)).toBe(false);
    expect(validDeviationObservation(10,9000,50)).toBe(false);
    expect(validDeviationObservation(null,1000,50)).toBe(false);
  });
  it('accepts Russian/Kazakh spelling variants without changing display names',()=>{
    expect(normalizeLocalAddress('Сәтпаев көшесі, 12')).toBe(normalizeLocalAddress('ул. Сатпаев, д. 12'));
  });
  it('does not confuse live PID or a different freeze frame with frame zero',()=>{
    expect(freezeFrameBytes('41 0C 1F 40','0C')).toBeNull();
    expect(freezeFrameBytes('42 0C 01 1F 40','0C')).toBeNull();
    expect(freezeFrameBytes('42 0C 00 1F 40','0C')).toEqual([31,64]);
    expect(freezeFrameCode('NO DATA')).toEqual({code:null,confirmed:false});
    expect(freezeFrameCode('42 02 00 03 00')).toEqual({code:'P0300',confirmed:true});
    expect(freezeFrameCode('42 02 00 00 00')).toEqual({code:null,confirmed:true});
  });
  it('validates native tracks and does not expose content URI or invalid cover data',()=>{
    const id='saf-'+'a'.repeat(32);
    const track=parseNativeMusicTrack({id,source:'usb',title:'Song',uri:'content://private',coverArtUrl:'javascript:alert(1)'});
    expect(track).toMatchObject({id,title:'Song',source:'usb'});
    expect(track).not.toHaveProperty('uri');
    expect(track).not.toHaveProperty('coverArtUrl');
    expect(parseNativeMusicTrack({id:'invalid',source:'usb',title:'Song'})).toBeNull();
    expect(parseNativeMusicState({id,playing:true,positionSec:123,track})?.positionSec).toBe(123);
  });
  it('restores and deduplicates media preferences',()=>{
    localStorage.setItem(MUSIC_PREFS,JSON.stringify({shuffle:true,repeat:false,likedIds:['a','a','b',42]}));
    expect(readMusicPrefs()).toEqual({shuffle:true,repeat:false,likedIds:['a','b']});
  });
  it('recovers the committed profile after corruption during an interrupted write',()=>{
    expect(persistProfile(DEFAULT_SETTINGS)).toBe(true);
    const committed=JSON.parse(localStorage.getItem(PROFILE_INTEGRITY_KEY)!);
    localStorage.setItem(PROFILE_INTEGRITY_KEY,JSON.stringify({...committed,pending:true,next:'unknown'}));
    localStorage.setItem(PROFILE_KEY,JSON.stringify({...DEFAULT_SETTINGS,vehicleName:'Corrupted'}));
    expect(recoverProfile(localStorage).source).toBe('journal');
  });
  it('protects even manual Ultra from thermal pressure and gates live cache independently',()=>{
    const web={bigInt:true,cssGrid:true,resizeObserver:true,webgl:true};
    const device=normalizeDevicePerformance({thermalStatus:3,freeStorageMb:80,totalRamMb:8192,cpuCores:8});
    expect(device.freeStorageMb).toBe(80);
    expect(initialAdaptiveState('ultra',device,web).effective).toBe('lite');
    setLiveCacheStoragePressure(true);
    expect(hasLiveCacheStoragePressure()).toBe(true);
  });
});
