import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ConnectionsModalTab } from '../components/ConnectionsModal';
import type { DevicePairingTab } from '../components/modals/DevicePairingModal';
import type { MaintenanceModalTarget } from '../components/modals/NearestMaintenanceModal';
import { FIRST_RUN_SETUP_STORAGE_KEY } from '../components/modals/firstRunSetup';

export interface LauncherModalsContextValue {
  connectionsModalOpen: boolean;
  setConnectionsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  connectionsModalTab: ConnectionsModalTab;
  setConnectionsModalTab: React.Dispatch<React.SetStateAction<ConnectionsModalTab>>;
  telemetryModalOpen: boolean;
  setTelemetryModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  telemetryInitialTab: 'live' | 'dtc';
  setTelemetryInitialTab: React.Dispatch<React.SetStateAction<'live' | 'dtc'>>;
  tpmsModalOpen: boolean;
  setTpmsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  warningsModalOpen: boolean;
  setWarningsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  calendarModalOpen: boolean;
  setCalendarModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  updateModalOpen: boolean;
  setUpdateModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  devicePairingOpen: boolean;
  setDevicePairingOpen: React.Dispatch<React.SetStateAction<boolean>>;
  devicePairingTab: DevicePairingTab;
  setDevicePairingTab: React.Dispatch<React.SetStateAction<DevicePairingTab>>;
  firstRunSetupOpen: boolean;
  setFirstRunSetupOpen: React.Dispatch<React.SetStateAction<boolean>>;
  firstRunPromptedRef: { current: boolean };
  maintModalTarget: MaintenanceModalTarget | null;
  setMaintModalTarget: React.Dispatch<React.SetStateAction<MaintenanceModalTarget | null>>;
  openConnectionsModal: (tab?: ConnectionsModalTab) => void;
  openTelemetryModal: (tab?: 'live' | 'dtc') => void;
  openDevicePairingModal: (tab?: DevicePairingTab) => void;
  finishFirstRunSetup: () => void;
  closeAllModals: () => void;
}

const LauncherModalsContext = createContext<LauncherModalsContextValue | null>(null);

export const LauncherModalsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [connectionsModalOpen, setConnectionsModalOpen] = useState<boolean>(false);
  const [connectionsModalTab, setConnectionsModalTab] = useState<ConnectionsModalTab>('bluetooth');
  const [telemetryModalOpen, setTelemetryModalOpen] = useState<boolean>(false);
  const [telemetryInitialTab, setTelemetryInitialTab] = useState<'live' | 'dtc'>('live');
  const [tpmsModalOpen, setTpmsModalOpen] = useState<boolean>(false);
  const [warningsModalOpen, setWarningsModalOpen] = useState<boolean>(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState<boolean>(false);
  const [updateModalOpen, setUpdateModalOpen] = useState<boolean>(false);
  const [devicePairingOpen, setDevicePairingOpen] = useState<boolean>(false);
  const [devicePairingTab, setDevicePairingTab] = useState<DevicePairingTab>('bluetooth');
  const [firstRunSetupOpen, setFirstRunSetupOpen] = useState<boolean>(false);
  const firstRunPromptedRef = useRef<boolean>(false);
  const [maintModalTarget, setMaintModalTarget] = useState<MaintenanceModalTarget | null>(null);

  const openConnectionsModal = useCallback((tab: ConnectionsModalTab = 'bluetooth') => {
    setConnectionsModalTab(tab);
    setConnectionsModalOpen(true);
  }, []);

  const openTelemetryModal = useCallback((tab: 'live' | 'dtc' = 'live') => {
    setTelemetryInitialTab(tab);
    setTelemetryModalOpen(true);
  }, []);

  const openDevicePairingModal = useCallback((tab: DevicePairingTab = 'bluetooth') => {
    setDevicePairingTab(tab);
    setDevicePairingOpen(true);
  }, []);

  const finishFirstRunSetup = useCallback(() => {
    try {
      localStorage.setItem(FIRST_RUN_SETUP_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted webviews
    }
    firstRunPromptedRef.current = true;
    setFirstRunSetupOpen(false);
  }, []);

  const closeAllModals = useCallback(() => {
    setConnectionsModalOpen(false);
    setTelemetryModalOpen(false);
    setTpmsModalOpen(false);
    setWarningsModalOpen(false);
    setCalendarModalOpen(false);
    setUpdateModalOpen(false);
    setDevicePairingOpen(false);
    setFirstRunSetupOpen(false);
    setMaintModalTarget(null);
  }, []);

  const value = useMemo<LauncherModalsContextValue>(
    () => ({
      connectionsModalOpen,
      setConnectionsModalOpen,
      connectionsModalTab,
      setConnectionsModalTab,
      telemetryModalOpen,
      setTelemetryModalOpen,
      telemetryInitialTab,
      setTelemetryInitialTab,
      tpmsModalOpen,
      setTpmsModalOpen,
      warningsModalOpen,
      setWarningsModalOpen,
      calendarModalOpen,
      setCalendarModalOpen,
      updateModalOpen,
      setUpdateModalOpen,
      devicePairingOpen,
      setDevicePairingOpen,
      devicePairingTab,
      setDevicePairingTab,
      firstRunSetupOpen,
      setFirstRunSetupOpen,
      firstRunPromptedRef,
      maintModalTarget,
      setMaintModalTarget,
      openConnectionsModal,
      openTelemetryModal,
      openDevicePairingModal,
      finishFirstRunSetup,
      closeAllModals,
    }),
    [
      connectionsModalOpen,
      connectionsModalTab,
      telemetryModalOpen,
      telemetryInitialTab,
      tpmsModalOpen,
      warningsModalOpen,
      calendarModalOpen,
      updateModalOpen,
      devicePairingOpen,
      devicePairingTab,
      firstRunSetupOpen,
      maintModalTarget,
      openConnectionsModal,
      openTelemetryModal,
      openDevicePairingModal,
      finishFirstRunSetup,
      closeAllModals,
    ],
  );

  return (
    <LauncherModalsContext.Provider value={value}>{children}</LauncherModalsContext.Provider>
  );
};

export function useLauncherModals(): LauncherModalsContextValue {
  const ctx = useContext(LauncherModalsContext);
  if (!ctx) {
    throw new Error('useLauncherModals must be used inside LauncherModalsProvider');
  }
  return ctx;
}
