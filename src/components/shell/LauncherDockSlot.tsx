import React from 'react';
import type {
  ActiveScreen,
  DockIconKey,
  DockItemId,
  PinnedAndroidAppMeta,
} from '../../types/launcher';
import type { InstalledAndroidApp } from '../../types/nativeBridge';
import { BottomDock } from '../BottomDock';
import type { SettingsCategory } from '../views/SettingsView';

export type DockPosition = 'left' | 'right' | 'bottom';

export const DOCK_SIZE_PX = 58;

interface LauncherDockSlotProps {
  activeScreen: ActiveScreen;
  activeUtility: 'none' | 'obd';
  settingsCategory: SettingsCategory;
  dockPosition: DockPosition;
  dockApps: DockItemId[];
  maxDockApps: number;
  dockIconOverrides?: Partial<Record<DockItemId, DockIconKey>>;
  pinnedAndroidApps?: Record<string, PinnedAndroidAppMeta>;
  androidApps: InstalledAndroidApp[];
  volume: number;
  baseVolume: number;
  speedVolumeBoost: number;
  isDark: boolean;
  onDockAction: (id: DockItemId) => void;
  onOpenControlCenter?: () => void;
  onChangeDock: (
    nextApps: DockItemId[],
    nextOverrides?: Partial<Record<DockItemId, DockIconKey>>,
  ) => void;
  onConfigureQuickLaunch: (target: 'navi' | 'media') => void;
  onBackHome: () => void;
  onVolumeDelta: (delta: number) => void;
}

export const LauncherDockSlot = React.memo<LauncherDockSlotProps>(({
  activeScreen,
  activeUtility,
  settingsCategory,
  dockPosition,
  dockApps,
  maxDockApps,
  dockIconOverrides,
  pinnedAndroidApps,
  androidApps,
  volume,
  baseVolume,
  speedVolumeBoost,
  isDark,
  onDockAction,
  onOpenControlCenter,
  onChangeDock,
  onConfigureQuickLaunch,
  onBackHome,
  onVolumeDelta,
}) => {
  const dockNode = (
    <BottomDock
      activeScreen={activeScreen}
      activeUtility={activeUtility}
      settingsCategory={settingsCategory}
      dockPosition={dockPosition}
      dockApps={dockApps}
      maxDockApps={maxDockApps}
      dockIconOverrides={dockIconOverrides}
      pinnedAndroidApps={pinnedAndroidApps}
      androidApps={androidApps}
      volume={volume}
      baseVolume={baseVolume}
      speedVolumeBoost={speedVolumeBoost}
      isDark={isDark}
      onDockAction={onDockAction}
      onOpenControlCenter={onOpenControlCenter}
      onChangeDock={onChangeDock}
      onConfigureQuickLaunch={onConfigureQuickLaunch}
      onBackHome={onBackHome}
      onVolumeDelta={onVolumeDelta}
    />
  );

  if (activeScreen !== 'map') {
    return dockNode;
  }

  return (
    <div
      data-dock-over-map="true"
      className={`pointer-events-auto absolute z-20 flex ${
        dockPosition === 'left'
          ? 'inset-y-0 left-0'
          : dockPosition === 'right'
            ? 'inset-y-0 right-0'
            : 'inset-x-0 bottom-0'
      }`}
    >
      {dockNode}
    </div>
  );
});
