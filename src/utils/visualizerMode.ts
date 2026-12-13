import { notifyExtraStoreDirty, sanitizeVisualizerMode } from './backup';
import { safeLocalStorageSet } from './errorLog';

export type VisualizerMode = 'bars' | 'matrix' | 'wave';

const VISUALIZER_MODE_KEY = 'moondrive_visualizer_mode_v1';

export function loadVisualizerMode(): VisualizerMode {
  try {
    return sanitizeVisualizerMode(localStorage.getItem(VISUALIZER_MODE_KEY));
  } catch {
    return 'bars';
  }
}

export function saveVisualizerMode(mode: VisualizerMode): void {
  safeLocalStorageSet(VISUALIZER_MODE_KEY, mode, 'VISUALIZER_MODE_SAVE_ERROR');
  notifyExtraStoreDirty();
}
