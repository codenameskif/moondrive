// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { AUTO_BACKUP_STORAGE_KEY, buildBackupPayload } from './backup';
import { persistProfile, PROFILE_KEY, PROFILE_RECOVERY_KEY, recoverProfile } from './profileRecovery';

const custom = {...DEFAULT_SETTINGS, vehicleName:'Saved Car', themeSettings:{...DEFAULT_SETTINGS.themeSettings, backgroundStyle:'kitsune' as const}};
afterEach(()=>{vi.restoreAllMocks();localStorage.clear();});
describe('profile recovery journal',()=>{
  it('prioritizes valid primary over journal and legacy',()=>{
    localStorage.setItem(PROFILE_KEY,JSON.stringify(custom));
    localStorage.setItem(PROFILE_RECOVERY_KEY,JSON.stringify(DEFAULT_SETTINGS));
    expect(recoverProfile(localStorage)).toMatchObject({source:'primary',settings:{vehicleName:'Saved Car'}});
  });
  it.each(['{bad','null','[]','{}','{"alien":1}'])('recovers malformed primary %s', raw=>{
    expect(persistProfile(custom)).toBe(true);
    localStorage.setItem(PROFILE_KEY,raw);
    const recovered=recoverProfile(localStorage);
    expect(recovered).toMatchObject({source:'journal',settings:{vehicleName:'Saved Car',themeSettings:{backgroundStyle:'kitsune'}}});
  });
  it('recovers an existing auto-backup without applying extra stores',()=>{
    localStorage.setItem(AUTO_BACKUP_STORAGE_KEY, JSON.stringify(buildBackupPayload(custom)));
    expect(recoverProfile(localStorage)).toMatchObject({source:'auto-backup',settings:{vehicleName:'Saved Car'}});
  });
  it('does not overwrite journal after failed primary write',()=>{
    expect(persistProfile(custom)).toBe(true);
    const original=Storage.prototype.setItem;
    vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key,value){
      if(key===PROFILE_KEY) throw new DOMException('Quota','QuotaExceededError');
      return original.call(this,key,value);
    });
    expect(persistProfile(DEFAULT_SETTINGS)).toBe(false);
    expect(JSON.parse(localStorage.getItem(PROFILE_RECOVERY_KEY)!).vehicleName).toBe('Saved Car');
  });
  it('skips identical writes',()=>{
    persistProfile(custom);
    const spy=vi.spyOn(Storage.prototype,'setItem');
    expect(persistProfile(custom)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});

it('keeps vehicle records but never revives the former launcher profile',()=>{
  const old={...DEFAULT_SETTINGS,profileSchema:undefined,driverName:'Old',maintenanceSettings:{...DEFAULT_SETTINGS.maintenanceSettings,currentOdoKm:71235},
    workspace:{locked:true},cockpitSettings:{activeDesktopId:'classic'}};
  localStorage.setItem(PROFILE_KEY,JSON.stringify(old));
  localStorage.setItem(PROFILE_RECOVERY_KEY,JSON.stringify(old));
  localStorage.setItem(AUTO_BACKUP_STORAGE_KEY,JSON.stringify({format:'moondrive-backup',version:2,settings:old}));
  const current=recoverProfile(localStorage).settings;
  expect(current.maintenanceSettings.currentOdoKm).toBe(71235);
  expect(current.workspace).toEqual(DEFAULT_SETTINGS.workspace);
  expect(current.driverName).toBe(DEFAULT_SETTINGS.driverName);
  expect(current).not.toHaveProperty('cockpitSettings');
});
it('rejects a truncated record containing only the version marker',()=>{
  localStorage.setItem(PROFILE_KEY,JSON.stringify({profileSchema:3}));
  localStorage.setItem(PROFILE_RECOVERY_KEY,JSON.stringify(custom));
  expect(recoverProfile(localStorage).source).toBe('journal');
});
