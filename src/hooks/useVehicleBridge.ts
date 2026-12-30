import { useCallback, useRef } from 'react';
import type {
  ActiveMediaAppInfo,
  MonoDriveNativeBridge,
  MoonDriveNativeBridge,
} from '../types/nativeBridge';
import { useObdAlerts, type UseVehicleBridgeOptions } from './useObdAlerts';
import { useObdState } from './useObdState';
import { useObdTransport } from './useObdTransport';

export type {
  ActiveMediaAppInfo,
  MonoDriveNativeBridge,
  MoonDriveNativeBridge,
  UseVehicleBridgeOptions,
};
export { useObdAlerts, useObdState, useObdTransport };

export function useVehicleBridge(options: UseVehicleBridgeOptions = {}) {
  const optionsRef = useRef<UseVehicleBridgeOptions>(options);
  optionsRef.current = options;

  const isDemoActiveRef = useRef<() => boolean>(() => false);
  const hasActiveTransportRef = useRef<() => boolean>(() => false);

  const isDemoActive = useCallback(() => isDemoActiveRef.current(), []);
  const hasActiveTransport = useCallback(() => hasActiveTransportRef.current(), []);

  const alerts = useObdAlerts(optionsRef);

  const state = useObdState({
    optionsRef,
    isDemoActive,
    hasActiveTransport,
    evaluateThresholdAlerts: alerts.evaluateThresholdAlerts,
    evaluateDriftAlerts: alerts.evaluateDriftAlerts,
  });

  const transport = useObdTransport({
    optionsRef,
    alerts,
    state,
    isDemoActiveRef,
    hasActiveTransportRef,
  });

  return {
    telemetry: state.telemetry,
    usbLog: state.appendLog,
    canStatus: state.canStatus,
    tpmsStatus: state.tpmsStatus,
    obdState: state.obdState,
    obdEvents: alerts.obdEvents,
    demoScenario: transport.demoScenario,
    setDemoScenario: transport.setDemoScenario,
    blePickerOpen: transport.blePickerOpen,
    bleScanState: transport.bleScanState,
    tpmsScanState: transport.tpmsScanState,
    bleConnectingAddress: transport.bleConnectingAddress,
    blePickerError: transport.blePickerError,
    closeBlePicker: transport.closeBlePicker,
    rescanBleObd: transport.rescanBleObd,
    stopBleScanObd: transport.stopBleScanObd,
    selectBleObdDevice: transport.selectBleObdDevice,
    requestBleScanPermission: transport.requestBleScanPermission,
    openBleBluetoothSettings: transport.openBleBluetoothSettings,
    connectWsCan: transport.connectWsCan,
    connectSerialObd: transport.connectSerialObd,
    connectBleObd: transport.connectBleObd,
    connectWifiObd: transport.connectWifiObd,
    connectNativeObdTransport: transport.connectNativeObdTransport,
    setObdAutoReconnectEnabled: transport.setObdAutoReconnectEnabled,
    triggerObdReconnect: transport.triggerObdReconnect,
    refreshNativeTpmsState: transport.refreshNativeTpmsState,
    startTpmsScan: transport.startTpmsScan,
    stopTpmsScan: transport.stopTpmsScan,
    connectNativeTpmsDevice: transport.connectNativeTpmsDevice,
    setTpmsAutoReconnectEnabled: transport.setTpmsAutoReconnectEnabled,
    triggerTpmsReconnect: transport.triggerTpmsReconnect,
    connectBleTpms: transport.connectBleTpms,
    disconnectBleTpms: transport.disconnectBleTpms,
    startDemoObd: transport.startDemoObd,
    toggleDemoObd: transport.toggleDemoObd,
    disconnectCan: transport.disconnectCan,
    sendCanCommand: transport.sendCanCommand,
    readDtc: transport.readDtc,
    clearDtc: transport.clearDtc,
    readFreezeFrame: transport.readFreezeFrame,
    sendRawObdCommand: transport.sendRawObdCommand,
    clearObdLog: state.clearObdLog,
    toggleShowPoll: state.toggleShowPoll,
    clearObdEvents: alerts.clearObdEvents,
    resetTrip: state.resetTrip,
  };
}
