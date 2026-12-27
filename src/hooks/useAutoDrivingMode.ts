import { useCallback, useEffect, useState } from 'react';
import type { ActiveScreen } from '../types/launcher';

export type DrivingScreenMode = 'closed' | 'test' | 'auto';

interface UseAutoDrivingModeParams {
  activeScreen: ActiveScreen;
  autoDrivingMode: boolean;
  drivingSpeedThreshold: number;
  liveSpeedKmh: number | null;
}

export function useAutoDrivingMode({
  activeScreen,
  autoDrivingMode,
  drivingSpeedThreshold,
  liveSpeedKmh,
}: UseAutoDrivingModeParams) {
  const [drivingScreenMode, setDrivingScreenMode] = useState<DrivingScreenMode>('closed');
  const [drivingBypassed, setDrivingBypassed] = useState<boolean>(false);

  // Automatic Driving Mode based on speed threshold (suppressed while built-in map is active)
  useEffect(() => {
    if (!autoDrivingMode) {
      if (drivingScreenMode === 'auto') setDrivingScreenMode('closed');
      if (drivingBypassed) setDrivingBypassed(false);
      return;
    }
    if (activeScreen === 'map') {
      if (drivingScreenMode === 'auto') setDrivingScreenMode('closed');
      return;
    }
    if (liveSpeedKmh === null) return;

    if (liveSpeedKmh >= drivingSpeedThreshold) {
      if (!drivingBypassed && drivingScreenMode === 'closed') {
        setDrivingScreenMode('auto');
      }
    } else if (liveSpeedKmh < Math.max(5, drivingSpeedThreshold - 5)) {
      if (drivingBypassed) setDrivingBypassed(false);
      if (drivingScreenMode === 'auto' && liveSpeedKmh < 5) {
        setDrivingScreenMode('closed');
      }
    }
  }, [activeScreen, autoDrivingMode, drivingBypassed, drivingScreenMode, drivingSpeedThreshold, liveSpeedKmh]);

  const handleTestDrivingMode = useCallback(() => setDrivingScreenMode('test'), []);
  const handleExitDrivingTest = useCallback(() => setDrivingScreenMode('closed'), []);
  const handleUnlockDrivingScreen = useCallback(() => {
    if (drivingScreenMode === 'auto') {
      setDrivingBypassed(true);
    }
    setDrivingScreenMode('closed');
  }, [drivingScreenMode]);

  return {
    drivingScreenMode,
    handleTestDrivingMode,
    handleExitDrivingTest,
    handleUnlockDrivingScreen,
  };
}
