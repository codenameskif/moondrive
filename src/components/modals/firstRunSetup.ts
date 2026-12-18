export const FIRST_RUN_SETUP_STORAGE_KEY = 'moondrive_first_run_setup_done_v1';

export function shouldAutoOpenFirstRunWizard(params: {
  isNativeAndroid: boolean;
  alreadyDone: boolean;
  drivingScreenMode: 'closed' | 'test' | 'auto';
  liveSpeedKmh: number | null;
  updateModalOpen: boolean;
}): boolean {
  if (!params.isNativeAndroid) return false;
  if (params.alreadyDone) return false;
  if (params.drivingScreenMode !== 'closed') return false;
  if (params.updateModalOpen) return false;
  if ((params.liveSpeedKmh ?? 0) > 5) return false;
  return true;
}
