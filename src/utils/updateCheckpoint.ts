import type { LauncherSettings } from '../types/launcher';
import { buildBackupPayload, parseBackupPayload } from './backup';
import { PROFILE_KEY, recoverProfile } from './profileRecovery';
export const UPDATE_CHECKPOINT_KEY='moondrive:pre-update:v1';
export function makeUpdateCheckpoint(targetVersion:string,current?:LauncherSettings):boolean {
  try{
    const {settings,source}=recoverProfile(localStorage);
    // Refuse to overwrite a good checkpoint with defaults if a known existing
    // profile is corrupted. A truly new install can safely save defaults.
    if(!current&&source==='default'&&localStorage.getItem(PROFILE_KEY))return false;
    const backup=buildBackupPayload(current??settings);
    const snapshot=JSON.stringify({targetVersion,createdAt:Date.now(),backup});
    localStorage.setItem(UPDATE_CHECKPOINT_KEY,snapshot);
    const readback=localStorage.getItem(UPDATE_CHECKPOINT_KEY);
    if(readback!==snapshot)return false;
    return parseBackupPayload(JSON.stringify(JSON.parse(readback).backup)).ok;
  }catch{return false;}
}
