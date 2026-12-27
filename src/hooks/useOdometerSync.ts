import { useEffect, useRef } from 'react';
import type { LauncherSettings } from '../types/launcher';

interface UseOdometerSyncParams {
  odometerKm: number | null;
  tripKm: number | null;
  autoSyncOdometer: boolean;
  currentOdoKm: number;
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
}

export function useOdometerSync({
  odometerKm,
  tripKm,
  autoSyncOdometer,
  currentOdoKm,
  updateProfile,
}: UseOdometerSyncParams): void {
  const lastSyncedTripKmRef = useRef<number>(0);

  useEffect(() => {
    if (!autoSyncOdometer) {
      lastSyncedTripKmRef.current = tripKm ?? 0;
      return;
    }

    const liveOdo =
      odometerKm !== null && Number.isFinite(odometerKm) && odometerKm > 0
        ? Math.round(odometerKm)
        : null;

    if (liveOdo !== null) {
      if (Math.abs(liveOdo - currentOdoKm) >= 1) {
        updateProfile((p) => ({
          ...p,
          maintenanceSettings: {
            ...p.maintenanceSettings,
            currentOdoKm: liveOdo,
          },
        }));
      }
      if (tripKm !== null && Number.isFinite(tripKm)) {
        lastSyncedTripKmRef.current = tripKm;
      }
      return;
    }

    if (tripKm === null || !Number.isFinite(tripKm)) return;
    if (tripKm < lastSyncedTripKmRef.current) {
      lastSyncedTripKmRef.current = tripKm;
      return;
    }
    const deltaWholeKm = Math.floor(tripKm - lastSyncedTripKmRef.current);
    if (deltaWholeKm >= 1) {
      lastSyncedTripKmRef.current += deltaWholeKm;
      updateProfile((p) => ({
        ...p,
        maintenanceSettings: {
          ...p.maintenanceSettings,
          currentOdoKm: Math.min(2_000_000, p.maintenanceSettings.currentOdoKm + deltaWholeKm),
        },
      }));
    }
  }, [odometerKm, tripKm, autoSyncOdometer, currentOdoKm, updateProfile]);
}
