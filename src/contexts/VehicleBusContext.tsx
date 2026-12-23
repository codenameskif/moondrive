import React, { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import {
  getVehicleBus,
  type VehicleBus,
  type VehicleBusKeyMap,
  type VehicleBusSnapshot,
  type VehicleKeyId,
  type VehicleResolvedValue,
} from '../utils/vehicleBus';

const VehicleBusContext = createContext<VehicleBus | null>(null);

export interface VehicleBusProviderProps {
  bus?: VehicleBus;
  children: React.ReactNode;
}

export const VehicleBusProvider: React.FC<VehicleBusProviderProps> = ({ bus, children }) => {
  const resolvedBus = useMemo(() => bus ?? getVehicleBus(), [bus]);
  return (
    <VehicleBusContext.Provider value={resolvedBus}>
      {children}
    </VehicleBusContext.Provider>
  );
};

export function useVehicleBus(): VehicleBus {
  return useContext(VehicleBusContext) ?? getVehicleBus();
}

export function useVehicleReading<K extends VehicleKeyId>(
  key: K,
): VehicleResolvedValue<VehicleBusKeyMap[K]> | null {
  const bus = useVehicleBus();
  const subscribe = useCallback((onStoreChange: () => void) => bus.subscribe(key, onStoreChange), [bus, key]);
  const getSnapshot = useCallback(() => bus.resolve(key), [bus, key]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useVehicleValue<K extends VehicleKeyId>(
  key: K,
): VehicleBusKeyMap[K] | null {
  const bus = useVehicleBus();
  const subscribe = useCallback((onStoreChange: () => void) => bus.subscribe(key, onStoreChange), [bus, key]);
  const getSnapshot = useCallback(() => bus.getValue(key), [bus, key]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useVehicleBusSnapshot(): VehicleBusSnapshot {
  const bus = useVehicleBus();
  const subscribe = useCallback((onStoreChange: () => void) => bus.subscribeAll(onStoreChange), [bus]);
  const getSnapshot = useCallback(() => bus.getSnapshot(), [bus]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
