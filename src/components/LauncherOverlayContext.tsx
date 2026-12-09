import { createContext, useContext } from 'react';

export interface LauncherOverlayContextValue {
  frameEl: HTMLDivElement | null;
  modalHostEl: HTMLDivElement | null;
  dropdownHostEl: HTMLDivElement | null;
}

export const LauncherOverlayContext = createContext<LauncherOverlayContextValue>({
  frameEl: null,
  modalHostEl: null,
  dropdownHostEl: null,
});

export const useLauncherOverlay = () => useContext(LauncherOverlayContext);
