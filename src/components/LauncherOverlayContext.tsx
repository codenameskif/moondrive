import { createContext, useContext } from 'react';

export interface LauncherOverlayContextValue {
  frameEl: HTMLDivElement | null;
  modalHostEl: HTMLDivElement | null;
  dropdownHostEl: HTMLDivElement | null;
  /** Full-screen lock/power/background state: dismiss and block transient dropdowns. */
  dropdownsBlocked?: boolean;
  openWorkspaceEditor?: () => void;
  workspaceMoving?: boolean;
}

export const LauncherOverlayContext = createContext<LauncherOverlayContextValue>({
  frameEl: null,
  modalHostEl: null,
  dropdownHostEl: null,
  dropdownsBlocked: false,
});

export const useLauncherOverlay = () => useContext(LauncherOverlayContext);
