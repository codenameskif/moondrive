import React, { useEffect, useRef } from 'react';
import {
  AppUpdateModal,
  BleObdPickerModal,
  CalendarModal,
  ConnectionsModal,
  DevicePairingModal,
  FirstRunSetupModal,
  NearestMaintenanceModal,
  TelemetryModal,
  VehicleTpmsModal,
  WarningsModal,
} from '../lazyScreens';
import { FIRST_RUN_SETUP_STORAGE_KEY, shouldAutoOpenFirstRunWizard } from './firstRunSetup';
import type { DevicePairingTab } from './DevicePairingModal';
import type { SettingsCategory } from '../views/SettingsView';
import { useLauncherModals } from '../../contexts/LauncherModalsContext';
import type { UseGitHubUpdateResult } from '../../hooks/useGitHubUpdate';
import type { WeatherData } from '../../hooks/useWeather';
import type { DetectedProblem } from '../../utils/driverBriefing';
import type {
  ActiveScreen,
  AudioSettings,
  BluetoothDevice,
  CanBusStatus,
  CarTelemetry,
  GpsReading,
  HardwareModules,
  LauncherSettings,
  NetworkLiveStatus,
  ObdAlertEvent,
  ObdDemoScenario,
  ObdDiagnosticsState,
  OsmNearbyPoi,
  OsmPoiKind,
  ThemeMode,
  TpmsBridgeStatus,
} from '../../types/launcher';
import type {
  HardwareActionFeedback,
  HardwareActionOutcome,
  HeadUnitPlatformSnapshot,
  LauncherStatusSnapshot,
  NativeBtScanStateSnapshot,
  NativeHardwareActionResult,
  NativeObdBleScanDevice,
  NativeObdBleScanState,
  NativeOperationResult,
  NativePermissionKey,
  NativePermissionRequestResult,
  NativePermissionsSnapshot,
  NativeTpmsScanState,
  NativeWifiStateSnapshot,
  SystemCapabilities,
} from '../../types/nativeBridge';
import { getNativeBridge } from '../../utils/nativeBridge';

export interface LauncherModalsHostProps {
  profile: LauncherSettings;
  updateProfile: (updater: (prev: LauncherSettings) => LauncherSettings) => void;
  now: Date;
  isDark: boolean;
  ramTotalGb: number | null;
  isNativeAndroid: boolean;
  headUnitPlatform: HeadUnitPlatformSnapshot | null;
  network: NetworkLiveStatus;
  gps: GpsReading;
  capabilities: SystemCapabilities;
  permissionsState: NativePermissionsSnapshot | null;
  permissionFeedback: string | null;
  launcherStatus: LauncherStatusSnapshot | null;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  obdEvents: ObdAlertEvent[];
  tpmsStatus: TpmsBridgeStatus;
  telemetry: CarTelemetry;
  demoScenario: ObdDemoScenario;
  setDemoScenario: (scenario: ObdDemoScenario) => void;
  blePickerOpen: boolean;
  bleScanState: NativeObdBleScanState;
  bleConnectingAddress: string | null;
  blePickerError: string | null;
  closeBlePicker: () => void;
  rescanBleObd: () => void;
  stopBleScanObd: () => void;
  selectBleObdDevice: (device: NativeObdBleScanDevice) => Promise<void> | void;
  requestBleScanPermission: () => void;
  openBleBluetoothSettings: () => void;
  tpmsScanState: NativeTpmsScanState;
  startTpmsScan: () => void;
  stopTpmsScan: () => void;
  connectNativeTpmsDevice: (address: string) => Promise<{ ok: boolean; error?: string }>;
  setTpmsAutoReconnectEnabled: (enabled: boolean) => void;
  triggerTpmsReconnect: () => void;
  connectBleTpms: () => void;
  disconnectBleTpms: () => void;
  startDemoObd: () => void;
  toggleDemoObd: () => void;
  connectSerialObd: () => void;
  connectBleObd: () => void;
  connectWifiObd: (addr?: string) => void;
  connectWsCan: (url: string) => void;
  disconnectCan: () => void;
  sendCanCommand: (cmd: string) => boolean;
  readDtc: () => void;
  clearDtc: () => void;
  readFreezeFrame: () => void;
  sendRawObdCommand: (cmd: string) => Promise<string>;
  clearObdLog: () => void;
  toggleShowPoll: () => void;
  clearObdEvents: () => void;
  setObdAutoReconnectEnabled: (enabled: boolean) => void;
  triggerObdReconnect: () => void;
  hardwareFeedback: HardwareActionFeedback | null;
  onClearHardwareFeedback: () => void;
  btFeedback: string | null;
  clearBtFeedback: () => void;
  androidPairedDevices: BluetoothDevice[];
  savedBtDevices: BluetoothDevice[];
  connectedBtDevices: BluetoothDevice[];
  wifiState: NativeWifiStateSnapshot | null;
  btScanState: NativeBtScanStateSnapshot | null;
  refreshNativeBluetooth: () => BluetoothDevice[] | null;
  scanBluetoothDevices: () => NativeOperationResult;
  stopBluetoothScan: () => NativeOperationResult;
  pairBluetoothDevice: (address: string) => NativeOperationResult;
  unpairBluetoothDevice: (address: string) => NativeOperationResult;
  onConnectBtDevice: (idOrAddress: string, connect: boolean) => NativeHardwareActionResult;
  saveBtDevice: (name: string, type?: BluetoothDevice['type']) => void;
  removeSavedBtDevice: (id: string) => void;
  refreshWifiState: () => NativeOperationResult | NativeWifiStateSnapshot | null;
  scanWifiNetworks: () => NativeOperationResult;
  requestPermission: (key: NativePermissionKey | string) => NativePermissionRequestResult;
  requestPermissionsForKeys: (keys: string[]) => NativePermissionRequestResult;
  openPermissionSettings: (key: NativePermissionKey | string) => boolean;
  recheckPermissions: () => NativePermissionsSnapshot | null;
  requestDefaultLauncher: () => NativeOperationResult;
  onToggleHardware: (
    key: keyof Pick<
      HardwareModules,
      'wifiEnabled' | 'hotspotEnabled' | 'bluetoothEnabled' | 'gsmEnabled' | 'airplaneMode' | 'gpsEnabled'
    >,
  ) => HardwareActionOutcome;
  detectedProblems: DetectedProblem[];
  fuelPois: OsmNearbyPoi[];
  repairPois: OsmNearbyPoi[];
  restPois: OsmNearbyPoi[];
  poiLoading: boolean;
  hasGpsFix: boolean;
  navigatorLabel: string;
  onNavigateToPoi: (poi: OsmNearbyPoi) => void;
  onSearchNavigatorPoi: (kind: OsmPoiKind) => void;
  onMarkRested: () => void;
  onSnoozeFatigue: () => void;
  weather: WeatherData | null;
  githubUpdate: UseGitHubUpdateResult;
  liveSpeedKmh: number | null;
  drivingScreenMode: 'closed' | 'test' | 'auto';
  onDisplayOff: () => void;
  onReboot: () => void;
  onPowerOff: () => void;
  onNavigateScreen: (screen: ActiveScreen, settingsCat?: SettingsCategory) => void;
  onOpenDevicePairing: (tab?: DevicePairingTab) => void;
}

export const LauncherModalsHost: React.FC<LauncherModalsHostProps> = ({
  profile,
  updateProfile,
  now,
  isDark,
  ramTotalGb,
  isNativeAndroid,
  headUnitPlatform,
  network,
  gps,
  capabilities,
  permissionsState,
  permissionFeedback,
  launcherStatus,
  canStatus,
  obdState,
  obdEvents,
  tpmsStatus,
  telemetry,
  demoScenario,
  setDemoScenario,
  blePickerOpen,
  bleScanState,
  bleConnectingAddress,
  blePickerError,
  closeBlePicker,
  rescanBleObd,
  stopBleScanObd,
  selectBleObdDevice,
  requestBleScanPermission,
  openBleBluetoothSettings,
  tpmsScanState,
  startTpmsScan,
  stopTpmsScan,
  connectNativeTpmsDevice,
  setTpmsAutoReconnectEnabled,
  triggerTpmsReconnect,
  connectBleTpms,
  disconnectBleTpms,
  startDemoObd,
  toggleDemoObd,
  connectSerialObd,
  connectBleObd,
  connectWifiObd,
  connectWsCan,
  disconnectCan,
  sendCanCommand,
  readDtc,
  clearDtc,
  readFreezeFrame,
  sendRawObdCommand,
  clearObdLog,
  toggleShowPoll,
  clearObdEvents,
  setObdAutoReconnectEnabled,
  triggerObdReconnect,
  hardwareFeedback,
  onClearHardwareFeedback,
  btFeedback,
  clearBtFeedback,
  androidPairedDevices,
  savedBtDevices,
  connectedBtDevices,
  wifiState,
  btScanState,
  refreshNativeBluetooth,
  scanBluetoothDevices,
  stopBluetoothScan,
  pairBluetoothDevice,
  unpairBluetoothDevice,
  onConnectBtDevice,
  saveBtDevice,
  removeSavedBtDevice,
  refreshWifiState,
  scanWifiNetworks,
  requestPermission,
  requestPermissionsForKeys,
  openPermissionSettings,
  recheckPermissions,
  requestDefaultLauncher,
  onToggleHardware,
  detectedProblems,
  fuelPois,
  repairPois,
  restPois,
  poiLoading,
  hasGpsFix,
  navigatorLabel,
  onNavigateToPoi,
  onSearchNavigatorPoi,
  onMarkRested,
  onSnoozeFatigue,
  weather,
  githubUpdate,
  liveSpeedKmh,
  drivingScreenMode,
  onDisplayOff,
  onReboot,
  onPowerOff,
  onNavigateScreen,
  onOpenDevicePairing,
}) => {
  const {
    connectionsModalOpen,
    setConnectionsModalOpen,
    connectionsModalTab,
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
    firstRunSetupOpen,
    setFirstRunSetupOpen,
    firstRunPromptedRef,
    maintModalTarget,
    setMaintModalTarget,
    finishFirstRunSetup,
  } = useLauncherModals();

  const updatePromptShownRef = useRef<string | null>(null);

  // Show GitHub update prompt only when parked and driving screen is closed
  useEffect(() => {
    const release = githubUpdate.latestRelease;
    if (!githubUpdate.hasUpdate || githubUpdate.isVersionSkipped || !release) return;
    if (updatePromptShownRef.current === release.version) return;
    if ((liveSpeedKmh ?? 0) > 5 || drivingScreenMode !== 'closed') return;
    const timer = window.setTimeout(() => {
      updatePromptShownRef.current = release.version;
      setUpdateModalOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    drivingScreenMode,
    githubUpdate.hasUpdate,
    githubUpdate.isVersionSkipped,
    githubUpdate.latestRelease,
    liveSpeedKmh,
    setUpdateModalOpen,
  ]);

  // Auto-open 3-step first-run setup wizard on native Android only when parked
  useEffect(() => {
    if (firstRunPromptedRef.current) return;
    let alreadyDone = false;
    try {
      alreadyDone = window.localStorage.getItem(FIRST_RUN_SETUP_STORAGE_KEY) === '1';
    } catch {
      alreadyDone = false;
    }
    if (
      !shouldAutoOpenFirstRunWizard({
        isNativeAndroid,
        alreadyDone,
        drivingScreenMode,
        liveSpeedKmh,
        updateModalOpen,
      })
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      firstRunPromptedRef.current = true;
      setFirstRunSetupOpen(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    isNativeAndroid,
    drivingScreenMode,
    liveSpeedKmh,
    updateModalOpen,
    firstRunPromptedRef,
    setFirstRunSetupOpen,
  ]);

  return (
    <>
      {connectionsModalOpen && (
        <ConnectionsModal
          open
          initialTab={connectionsModalTab}
          onClose={() => setConnectionsModalOpen(false)}
          hardware={profile.hardwareModules}
          network={network}
          gps={gps}
          canStatus={canStatus}
          isNativeAndroid={isNativeAndroid}
          headUnitPlatform={headUnitPlatform}
          permissionsState={permissionsState}
          capabilities={capabilities}
          hardwareFeedback={hardwareFeedback}
          btFeedback={btFeedback}
          onClearBtFeedback={clearBtFeedback}
          onClearHardwareFeedback={onClearHardwareFeedback}
          androidPairedDevices={androidPairedDevices}
          connectedBtDevices={connectedBtDevices}
          wifiState={wifiState}
          btScanState={btScanState}
          onToggleHardware={onToggleHardware}
          onRefreshBluetooth={refreshNativeBluetooth}
          onConnectBtDevice={onConnectBtDevice}
          onScanBluetooth={scanBluetoothDevices}
          onStopBluetoothScan={stopBluetoothScan}
          onPairBluetooth={pairBluetoothDevice}
          onUnpairBluetooth={unpairBluetoothDevice}
          onRefreshWifi={refreshWifiState}
          onScanWifi={scanWifiNetworks}
          onRequestPermission={requestPermission}
          onOpenTelemetry={() => setTelemetryModalOpen(true)}
          onDisconnectCan={disconnectCan}
          audio={profile.audioSettings}
          themeMode={profile.themeSettings.mode}
          isDark={isDark}
          ramTotalGb={ramTotalGb}
          onAudioChange={(patch: Partial<AudioSettings>) =>
            updateProfile((p) => ({
              ...p,
              audioSettings: { ...p.audioSettings, ...patch },
            }))
          }
          onThemeModeChange={(mode: ThemeMode) =>
            updateProfile((p) => ({
              ...p,
              themeSettings: { ...p.themeSettings, mode },
            }))
          }
          onDisplayOff={onDisplayOff}
          onOpenSettings={() => onNavigateScreen('settings')}
          onOpenDevicePairing={onOpenDevicePairing}
          onOpenPermissionSettings={openPermissionSettings}
          onReboot={onReboot}
          onPowerOff={onPowerOff}
        />
      )}

      {telemetryModalOpen && (
        <TelemetryModal
          open
          onClose={() => setTelemetryModalOpen(false)}
          canStatus={canStatus}
          obdState={obdState}
          initialTab={telemetryInitialTab}
          demoScenario={demoScenario}
          onChangeDemoScenario={setDemoScenario}
          customPids={profile.customPids}
          tempUnit={profile.mapWeatherSettings.tempUnit}
          thresholds={profile.safetySettings.obdThresholds}
          obdAlertsEnabled={profile.safetySettings.obdAlertsEnabled}
          onStartDemo={startDemoObd}
          onToggleDemo={toggleDemoObd}
          onConnectSerialObd={connectSerialObd}
          onConnectBleObd={connectBleObd}
          onConnectWifiObd={() => connectWifiObd(profile.obdWifiAddress)}
          onDisconnectCan={disconnectCan}
          onReadDtc={readDtc}
          onClearDtc={clearDtc}
          onReadFreezeFrame={readFreezeFrame}
          onSendRawCommand={sendRawObdCommand}
          onClearLog={clearObdLog}
          onToggleShowPoll={toggleShowPoll}
          onUpdateCustomPids={(updater) =>
            updateProfile((p) => ({
              ...p,
              customPids: updater(p.customPids),
            }))
          }
        />
      )}

      {tpmsModalOpen && (
        <VehicleTpmsModal
          open
          onClose={() => setTpmsModalOpen(false)}
          vehicleName={profile.vehicleName}
          telemetry={telemetry}
          canStatus={canStatus}
          tpmsStatus={tpmsStatus}
          tpmsUnit={profile.vehicleSettings.tpmsUnit}
          tempUnit={profile.mapWeatherSettings.tempUnit}
          onChangeTpmsUnit={(tpmsUnit) =>
            updateProfile((p) => ({
              ...p,
              vehicleSettings: { ...p.vehicleSettings, tpmsUnit },
            }))
          }
          onConnectBleTpms={connectBleTpms}
          onDisconnectBleTpms={disconnectBleTpms}
          onCalibrateTpms={() => sendCanCommand('calibrate_tpms')}
          onOpenTelemetry={() => {
            setTpmsModalOpen(false);
            setTelemetryInitialTab('live');
            setTelemetryModalOpen(true);
          }}
        />
      )}

      {warningsModalOpen && (
        <WarningsModal
          open
          problems={detectedProblems}
          hasObdEvents={obdEvents.length > 0}
          nearbyPoiEnabled={
            (profile.safetySettings.nearbyPoiAssistEnabled ?? true) &&
            profile.hardwareModules.gpsEnabled
          }
          fuelPois={fuelPois}
          repairPois={repairPois}
          restPois={restPois}
          poiLoading={poiLoading}
          hasGpsFix={hasGpsFix}
          navigatorLabel={navigatorLabel}
          onNavigateToPoi={onNavigateToPoi}
          onSearchNavigatorPoi={onSearchNavigatorPoi}
          onMarkRested={onMarkRested}
          onSnoozeFatigue={onSnoozeFatigue}
          onClearObdEvents={clearObdEvents}
          onClose={() => setWarningsModalOpen(false)}
          onAction={(target, opts) => {
            setWarningsModalOpen(false);
            if (target === 'telemetry') {
              setTelemetryInitialTab(opts?.telemetryTab ?? 'live');
              setTelemetryModalOpen(true);
            } else if (target === 'tpms') {
              setTpmsModalOpen(true);
            } else if (target === 'checklist') {
              onNavigateScreen('checklist');
            } else if (target === 'maintenance') {
              onNavigateScreen('settings', 'maint');
            } else if (target === 'kit') {
              onNavigateScreen('settings', 'kit');
            } else if (target === 'weather') {
              onNavigateScreen('settings', 'wx');
            }
          }}
        />
      )}

      {Boolean(maintModalTarget) && (
        <NearestMaintenanceModal
          open
          target={maintModalTarget}
          now={now}
          telemetry={telemetry}
          maintenanceSettings={profile.maintenanceSettings}
          firstAidSettings={profile.firstAidSettings}
          distanceUnit={profile.vehicleSettings.distanceUnit}
          speedUnit={profile.vehicleSettings.speedUnit}
          language={profile.systemSettings.language}
          weather={weather}
          onClose={() => setMaintModalTarget(null)}
          onOpenKit={() => onNavigateScreen('settings', 'kit')}
          onUpdateSettings={updateProfile}
        />
      )}

      {calendarModalOpen && (
        <CalendarModal
          open
          now={now}
          language={profile.systemSettings.language}
          maintenanceSettings={profile.maintenanceSettings}
          firstAidSettings={profile.firstAidSettings}
          calendarReminders={profile.calendarReminders}
          onAddReminder={({ dateIso, title, repeatYearly }) =>
            updateProfile((p) => ({
              ...p,
              calendarReminders: [
                ...(p.calendarReminders ?? []),
                {
                  id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  dateIso,
                  title,
                  repeatYearly,
                  createdAt: Date.now(),
                },
              ],
            }))
          }
          onRemoveReminder={(id) =>
            updateProfile((p) => ({
              ...p,
              calendarReminders: (p.calendarReminders ?? []).filter((r) => r.id !== id),
            }))
          }
          onOpenMaintenance={() => {
            setCalendarModalOpen(false);
            onNavigateScreen('settings', 'maint');
          }}
          onOpenKit={() => {
            setCalendarModalOpen(false);
            onNavigateScreen('settings', 'kit');
          }}
          onClose={() => setCalendarModalOpen(false)}
        />
      )}

      {blePickerOpen && (
        <BleObdPickerModal
          open
          scanState={bleScanState}
          connectingAddress={bleConnectingAddress}
          errorMessage={blePickerError}
          onClose={closeBlePicker}
          onRescan={rescanBleObd}
          onStopScan={stopBleScanObd}
          onSelectDevice={selectBleObdDevice}
          onRequestPermission={requestBleScanPermission}
          onOpenBluetoothSettings={openBleBluetoothSettings}
        />
      )}

      {updateModalOpen && (
        <AppUpdateModal
          open
          updater={githubUpdate}
          isNativeAndroid={isNativeAndroid}
          onClose={() => setUpdateModalOpen(false)}
          onOpenAboutSettings={() => onNavigateScreen('settings', 'apk')}
        />
      )}

      {devicePairingOpen && (
        <DevicePairingModal
          open
          initialTab={devicePairingTab}
          onClose={() => setDevicePairingOpen(false)}
          isNativeAndroid={isNativeAndroid}
          bluetoothEnabled={profile.hardwareModules.bluetoothEnabled}
          canAccessBluetooth={capabilities.canAccessBluetooth}
          androidPairedDevices={androidPairedDevices}
          savedBtDevices={savedBtDevices}
          btScanState={btScanState}
          btFeedback={btFeedback}
          onRefreshBluetooth={refreshNativeBluetooth}
          onScanBluetooth={scanBluetoothDevices}
          onStopBluetoothScan={stopBluetoothScan}
          onPairBluetooth={pairBluetoothDevice}
          onUnpairBluetooth={unpairBluetoothDevice}
          onConnectBtDevice={onConnectBtDevice}
          onSaveBtDevice={saveBtDevice}
          onRemoveSavedBtDevice={removeSavedBtDevice}
          onRequestPermission={requestPermission}
          onOpenBtSettings={() => getNativeBridge()?.openSystemSettings?.('bluetooth')}
          canStatus={canStatus}
          obdAutoReconnect={profile.systemSettings.obdAutoReconnect !== false}
          onSetObdAutoReconnect={(enabled) => {
            updateProfile((p) => ({
              ...p,
              systemSettings: { ...p.systemSettings, obdAutoReconnect: enabled },
            }));
            setObdAutoReconnectEnabled(enabled);
          }}
          onTriggerObdReconnect={triggerObdReconnect}
          bleScanState={bleScanState}
          onStartObdBleScan={rescanBleObd}
          onStopObdBleScan={stopBleScanObd}
          onSelectObdBleDevice={selectBleObdDevice}
          onConnectBleObdWeb={connectBleObd}
          onConnectSerialObd={connectSerialObd}
          onConnectWifiObd={(addr) => connectWifiObd(addr ?? profile.obdWifiAddress)}
          onConnectWsCan={connectWsCan}
          onToggleDemoObd={toggleDemoObd}
          onDisconnectCan={disconnectCan}
          obdWifiAddress={profile.obdWifiAddress ?? '192.168.0.10:35000'}
          canWsUrl={profile.canWsUrl}
          tpmsStatus={tpmsStatus}
          tpmsScanState={tpmsScanState}
          tpmsAutoReconnect={profile.systemSettings.tpmsAutoReconnect !== false}
          telemetry={telemetry}
          tpmsUnit={profile.vehicleSettings.tpmsUnit}
          onSetTpmsAutoReconnect={(enabled) => {
            updateProfile((p) => ({
              ...p,
              systemSettings: { ...p.systemSettings, tpmsAutoReconnect: enabled },
            }));
            setTpmsAutoReconnectEnabled(enabled);
          }}
          onTriggerTpmsReconnect={triggerTpmsReconnect}
          onStartTpmsScan={startTpmsScan}
          onStopTpmsScan={stopTpmsScan}
          onConnectTpmsDevice={connectNativeTpmsDevice}
          onConnectBleTpmsWeb={connectBleTpms}
          onDisconnectBleTpms={disconnectBleTpms}
        />
      )}

      {firstRunSetupOpen && (
        <FirstRunSetupModal
          open
          onClose={() => setFirstRunSetupOpen(false)}
          onFinish={finishFirstRunSetup}
          isNativeAndroid={isNativeAndroid}
          permissionsState={permissionsState}
          permissionFeedback={permissionFeedback}
          launcherStatus={launcherStatus}
          headUnitPlatform={headUnitPlatform}
          onRequestPermissionsForKeys={requestPermissionsForKeys}
          onRequestPermission={requestPermission}
          onOpenPermissionSettings={openPermissionSettings}
          onRecheckPermissions={recheckPermissions}
          onRequestDefaultLauncher={requestDefaultLauncher}
          onOpenDevicePairing={onOpenDevicePairing}
        />
      )}
    </>
  );
};
