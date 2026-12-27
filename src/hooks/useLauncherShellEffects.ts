import { useEffect, useRef } from 'react';
import type { ParkingAlertSound, TouchSoundStyle } from '../types/launcher';
import {
  computeParkingTimerStatus,
  getParkingExpiryKey,
  loadParkingSpot,
  PARKING_CHANGED_EVENT,
  PARKING_STORAGE_KEY,
} from '../utils/parking';
import {
  playParkingTimerAlertSound,
  playUiClickSound,
  primeAlertAudio,
} from '../utils/soundAlert';

const INTERACTIVE_SELECTOR =
  'button, a[href], [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="option"], [role="menuitem"], [role="checkbox"], summary';

/**
 * Global touch feedback sound listener (delegated at document level so individual
 * controls never allocate click handlers).
 */
export function useGlobalTouchSounds(enabled: boolean, style: TouchSoundStyle) {
  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;
  const styleRef = useRef<TouchSoundStyle>(style);
  styleRef.current = style;

  useEffect(() => {
    const handlePointerDown = () => {
      if (enabledRef.current) primeAlertAudio();
    };
    const handleGlobalClick = (e: MouseEvent) => {
      if (!enabledRef.current) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest('[data-no-global-click-sound="true"]')) return;
      const control = target.closest(INTERACTIVE_SELECTOR);
      if (!control) return;
      if (control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') {
        return;
      }
      playUiClickSound(styleRef.current);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handleGlobalClick, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handleGlobalClick, true);
    };
  }, []);
}

/**
 * Polls active parking timer only while one is set and fires alert audio once on expiry.
 */
export function useParkingExpiryAlert(enabled: boolean, sound: ParkingAlertSound) {
  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;
  const soundRef = useRef<ParkingAlertSound>(sound);
  soundRef.current = sound;
  const alertedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let intervalId: number | null = null;

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const checkExpiry = (isInitialLoad = false) => {
      const spot = loadParkingSpot();
      const expiryKey = getParkingExpiryKey(spot);
      if (!spot || !expiryKey) {
        stopPolling();
        return;
      }
      const status = computeParkingTimerStatus(spot, Date.now());
      if (status.isExpired) {
        if (!alertedKeysRef.current.has(expiryKey)) {
          alertedKeysRef.current.add(expiryKey);
          const staleMs = status.remainingMs !== null ? Math.abs(status.remainingMs) : 0;
          if ((!isInitialLoad || staleMs < 10_000) && enabledRef.current) {
            playParkingTimerAlertSound(soundRef.current);
          }
        }
        stopPolling();
        return;
      }
      if (intervalId === null) {
        intervalId = window.setInterval(() => checkExpiry(false), 1000);
      }
    };

    const handleParkingChanged = () => checkExpiry(false);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PARKING_STORAGE_KEY) {
        checkExpiry(false);
      }
    };

    checkExpiry(true);
    window.addEventListener(PARKING_CHANGED_EVENT, handleParkingChanged);
    window.addEventListener('storage', handleStorage);
    return () => {
      stopPolling();
      window.removeEventListener(PARKING_CHANGED_EVENT, handleParkingChanged);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);
}
