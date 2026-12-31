import { useCallback, useEffect, useState } from 'react';
import { INITIAL_CAN_STATUS } from '../../data/defaults';
import type { CanBusStatus, CarTelemetry } from '../../types/launcher';
import type {
  NativeModuleStates,
  NativeModuleStatus,
  NativeObdBleScanDevice,
  NativeObdBleScanState,
  NativeObdEventPayload,
  NativeTpmsScanState,
  NativeTpmsStatus,
} from '../../types/nativeBridge';
import { t } from '../../utils/i18n';
import {
  awaitNativeOperation,
  getNativeBridge,
  parseBridgeOperationResult,
  parseBridgePayload,
  subscribeNativeEvent,
} from '../../utils/nativeBridge';
import { sortNativeBleObdDevices } from '../../utils/obdBleWeb';
import { extractTpmsFromObdPids } from '../../utils/tpms';
import type { useObdState } from '../useObdState';

export function localizeNativeObdError(
  code?: string | null,
  fallbackReason?: string | null,
): string | null {
  switch (code) {
    case 'BLE_HARDWARE_UNSUPPORTED':
      return t('Устройство не поддерживает Bluetooth Low Energy');
    case 'BLUETOOTH_SCAN_PERMISSION_DENIED':
      return t('Нужно разрешение Bluetooth для поиска BLE-сканера');
    case 'BLUETOOTH_PERMISSION_DENIED':
      return t('Нужно разрешение Bluetooth для подключения');
    case 'BLUETOOTH_DISABLED':
      return t('Bluetooth выключен — включите Bluetooth на устройстве');
    case 'BLE_SCANNER_UNAVAILABLE':
      return t('Системный BLE-сканер недоступен');
    case 'BLE_SCAN_FAILED':
    case 'BLE_SCAN_START_ERROR':
      return t('Не удалось запустить поиск BLE-устройств');
    case 'OBD_DEVICE_NOT_FOUND':
      return t('OBD-II адаптер не найден');
    case 'OBD_BLE_CONNECT_FAILED':
      return t('Не удалось подключиться к BLE-адаптеру');
    case 'OBD_SPP_CONNECT_FAILED':
      return t('Не удалось подключиться к Bluetooth SPP-адаптеру');
    case 'OBD_TCP_CONNECT_FAILED':
      return t('Не удалось подключиться к Wi-Fi OBD-II адаптеру');
    case 'OBD_USB_CONNECT_FAILED':
      return t('Не удалось подключиться к USB OBD-II адаптеру');
    case 'USB_PERMISSION_DENIED':
      return t('Нет разрешения на доступ к USB OBD-II адаптеру');
    case 'USB_DEVICE_NOT_FOUND':
      return t('USB OBD-II адаптер не обнаружен');
    case 'USB_HOST_UNAVAILABLE':
      return t('USB Host недоступен на устройстве');
    case 'INVALID_OBD_TCP_ADDRESS':
      return t('Укажите корректный IP:порт Wi-Fi OBD-II адаптера');
    case 'OBD_MANAGER_RELEASED':
      return t('OBD-II менеджер остановлен');
    default:
      return fallbackReason?.trim() ? fallbackReason : null;
  }
}

export function localizeBleScanStateError(
  state: Pick<NativeObdBleScanState, 'btEnabled' | 'permissionGranted' | 'bleHardware' | 'error'>,
): string | null {
  if (!state.error) return null;
  if (state.btEnabled === false) {
    return t('Bluetooth выключен — включите Bluetooth на устройстве');
  }
  if (state.permissionGranted === false) {
    return t('Нужно разрешение Bluetooth для поиска BLE-сканера');
  }
  if (state.bleHardware === false) {
    return t('Устройство не поддерживает Bluetooth Low Energy');
  }
  if (/BluetoothLeScanner/i.test(state.error)) {
    return t('Системный BLE-сканер недоступен');
  }
  const scanCodeMatch = /Ошибка BLE-сканирования Android \(код\s+(-?\d+)\)/i.exec(state.error);
  if (scanCodeMatch) {
    return t('Ошибка BLE-сканирования Android ({})', scanCodeMatch[1]);
  }
  if (/не удалось запустить ble/i.test(state.error)) {
    return t('Не удалось запустить поиск BLE-устройств');
  }
  return state.error;
}

export function mapNativeObdPidsToTelemetry(
  pids?: Record<string, number | null>,
  baseTelemetry?: Partial<CarTelemetry>,
): Partial<CarTelemetry> {
  const telemetryPatch: Partial<CarTelemetry> = { ...(baseTelemetry ?? {}) };
  if (!pids) return telemetryPatch;

  if (typeof pids.spd === 'number') telemetryPatch.speedKmh = pids.spd;
  if (typeof pids.rpm === 'number') telemetryPatch.rpm = Math.round(pids.rpm);
  if (typeof pids.tmp === 'number') telemetryPatch.coolantTempC = Math.round(pids.tmp);
  if (typeof pids.volt === 'number') telemetryPatch.voltage12v = pids.volt;
  if (typeof pids.out === 'number') telemetryPatch.outsideTempC = Math.round(pids.out);
  if (typeof pids.odo === 'number') telemetryPatch.odometerKm = Math.round(pids.odo);
  if (typeof pids.fuel === 'number') telemetryPatch.fuelLevelPct = Math.round(pids.fuel);
  const extractedTires = extractTpmsFromObdPids(pids);
  if (extractedTires) {
    telemetryPatch.tiresBar = {
      ...(telemetryPatch.tiresBar ?? {}),
      ...extractedTires,
    } as CarTelemetry['tiresBar'];
  }
  return telemetryPatch;
}

export interface UseObdNativeTransportDeps {
  state: ReturnType<typeof useObdState>;
  demoActiveRef: { readonly current: boolean };
  disconnectCan: () => Promise<void>;
  readDtc: () => Promise<void>;
}

export function useObdNativeTransport({
  state,
  demoActiveRef,
  disconnectCan,
  readDtc,
}: UseObdNativeTransportDeps) {
  const {
    setCanStatus,
    canStatusRef,
    setTpmsStatus,
    setObdState,
    appendLog,
    recordSamples,
    mergeTelemetry,
  } = state;

  const [blePickerOpen, setBlePickerOpen] = useState<boolean>(false);
  const [bleConnectingAddress, setBleConnectingAddress] = useState<string | null>(null);
  const [blePickerError, setBlePickerError] = useState<string | null>(null);
  const [bleScanState, setBleScanState] = useState<NativeObdBleScanState>(() => ({
    scanning: false,
    devices: [],
    permissionGranted: true,
    btEnabled: true,
    bleHardware: true,
    error: null,
  }));
  const [tpmsScanState, setTpmsScanState] = useState<NativeTpmsScanState>(() => ({
    scanning: false,
    devices: [],
    permissionGranted: true,
    btEnabled: true,
    bleHardware: true,
    error: null,
  }));

  useEffect(() => {
    const bridge = getNativeBridge();
    if (bridge) {
      const modStates = parseBridgePayload<NativeModuleStates>(bridge.getModuleStates?.());
      const obdModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getObdStatus?.()) ?? modStates?.obd ?? null;
      const canModule =
        parseBridgePayload<NativeModuleStatus>(bridge.getCanStatus?.()) ?? modStates?.can ?? null;
      const tpmsModule =
        parseBridgePayload<NativeTpmsStatus>(bridge.getTpmsStatus?.()) ?? modStates?.tpms ?? null;
      const activeModule = obdModule?.connected
        ? obdModule
        : canModule?.connected
          ? canModule
          : obdModule ?? canModule;

      const initialTelemetry = parseBridgePayload<Partial<CarTelemetry> & { connected?: boolean }>(
        bridge.getTelemetry?.(),
      );
      const telemetryConfirmedConnected =
        initialTelemetry?.connected === true || modStates?.telemetry?.connected === true;

      if (activeModule?.connected) {
        setCanStatus({
          connected: true,
          source: activeModule.source ?? 'android-bridge',
          adapterName: activeModule.adapterName ?? 'Android Bridge',
          protocol: activeModule.protocol ?? null,
          baudRate: activeModule.baudRate ?? null,
          dtcCount: activeModule.dtcCodes ? activeModule.dtcCodes.length : null,
          dtcCodes: activeModule.dtcCodes ?? [],
          lastFrameAt: Date.now(),
          error: activeModule.error ?? null,
          reconnecting: Boolean(activeModule.reconnecting),
          reconnectAttempt: activeModule.reconnectAttempt ?? 0,
          autoReconnect: activeModule.autoReconnect ?? true,
          pollTier: activeModule.pollTier,
          pollIntervalMs: activeModule.pollIntervalMs,
          lastAddress: activeModule.lastAddress ?? null,
        });
        if (activeModule.vin) {
          setObdState((prev) => ({ ...prev, demo: false, vin: activeModule.vin ?? prev.vin }));
        }
      } else if (telemetryConfirmedConnected) {
        setCanStatus({
          connected: true,
          source: 'android-bridge',
          adapterName: 'Android Telemetry',
          protocol: null,
          baudRate: null,
          dtcCount: null,
          dtcCodes: [],
          lastFrameAt: Date.now(),
          error: null,
          reconnecting: false,
          reconnectAttempt: 0,
          autoReconnect: activeModule?.autoReconnect ?? true,
          lastAddress: activeModule?.lastAddress ?? null,
        });
      } else {
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          adapterName: activeModule?.adapterName ?? null,
          protocol: activeModule?.protocol ?? null,
          error: activeModule?.error ?? null,
          reconnecting: Boolean(activeModule?.reconnecting),
          reconnectAttempt: activeModule?.reconnectAttempt ?? 0,
          autoReconnect: activeModule?.autoReconnect ?? true,
          lastAddress: activeModule?.lastAddress ?? null,
        });
      }

      if (tpmsModule) {
        setTpmsStatus({
          connected: Boolean(tpmsModule.connected),
          source: tpmsModule.connected ? (tpmsModule.source ?? 'ble-tpms') : 'none',
          deviceName: tpmsModule.deviceName ?? null,
          lastFrameAt: tpmsModule.lastFrameAt ?? (tpmsModule.connected ? Date.now() : null),
          error: tpmsModule.error ?? null,
          reconnecting: Boolean(tpmsModule.reconnecting),
          reconnectAttempt: tpmsModule.reconnectAttempt ?? 0,
          autoReconnect: tpmsModule.autoReconnect ?? true,
          lastAddress: tpmsModule.lastAddress ?? null,
        });
        if (tpmsModule.tiresBar) {
          mergeTelemetry({ tiresBar: tpmsModule.tiresBar as CarTelemetry['tiresBar'] });
        }
      }

      if (initialTelemetry && Object.keys(initialTelemetry).length > 0) {
        mergeTelemetry(initialTelemetry);
      }
    }

    const handleNativeEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const customEv = ev as CustomEvent<
        Partial<CarTelemetry> & {
          connected?: boolean;
          source?: CanBusStatus['source'];
          adapterName?: string;
          dtcCodes?: string[];
          protocol?: string;
          error?: string | null;
        }
      >;
      if (!customEv.detail || typeof customEv.detail !== 'object') return;
      const isCanEvent = ev.type.endsWith(':can');
      const isConnected = customEv.detail.connected !== false;

      if (
        !isConnected &&
        (canStatusRef.current.source === 'obd-serial' ||
          canStatusRef.current.source === 'obd-ble' ||
          canStatusRef.current.source === 'obd-wifi' ||
          canStatusRef.current.source === 'can-ws')
      ) {
        return;
      }

      mergeTelemetry(customEv.detail);
      setCanStatus((prev) => {
        if (prev.source === 'demo-emu') return prev;
        if (
          !isConnected &&
          (prev.source === 'obd-serial' ||
            prev.source === 'obd-ble' ||
            prev.source === 'obd-wifi' ||
            prev.source === 'can-ws')
        ) {
          return prev;
        }
        return {
          ...prev,
          connected: isConnected,
          source: isConnected
            ? customEv.detail.source ?? (prev.source === 'disconnected' ? 'android-bridge' : prev.source)
            : 'disconnected',
          adapterName:
            customEv.detail.adapterName ??
            prev.adapterName ??
            (isConnected ? (isCanEvent ? 'Android CAN' : 'Android Telemetry') : null),
          protocol:
            customEv.detail.protocol ??
            prev.protocol ??
            (isConnected && isCanEvent ? 'CAN-Bus' : null),
          dtcCodes: customEv.detail.dtcCodes ?? prev.dtcCodes,
          dtcCount: customEv.detail.dtcCodes ? customEv.detail.dtcCodes.length : prev.dtcCount,
          lastFrameAt: isConnected ? Date.now() : prev.lastFrameAt,
          error: customEv.detail.error !== undefined ? customEv.detail.error : null,
        };
      });
    };

    const handleNativeObdEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const detail = (ev as CustomEvent<NativeObdEventPayload>).detail;
      if (!detail || typeof detail !== 'object') return;

      if (detail.tx) appendLog('tx', detail.tx, 'poll');
      if (detail.rx) appendLog('rx', detail.rx, 'poll');
      if (detail.err) appendLog('err', detail.err, 'app');
      if (Array.isArray(detail.pollErrors)) {
        for (const error of detail.pollErrors) if (typeof error === 'string') appendLog('err', error, 'poll');
      }
      if (detail.vinChecked || detail.vin || detail.connected === false) {
        setObdState(prev => ({ ...prev, demo: false, vin: detail.vin || '' }));
      }

      if (detail.pids && Object.keys(detail.pids).length > 0) {
        recordSamples(detail.pids);
      }

      const telemetryPatch = mapNativeObdPidsToTelemetry(detail.pids, detail.telemetry);
      if (Object.keys(telemetryPatch).length > 0) {
        mergeTelemetry(telemetryPatch, {
          skipObdSync: Boolean(detail.pids && Object.keys(detail.pids).length > 0),
        });
      }

      const hasPayloadSignal =
        Boolean(detail.pids && Object.keys(detail.pids).length > 0) ||
        Boolean(detail.telemetry && Object.keys(detail.telemetry).length > 0);

      setCanStatus((prev) => {
        if (prev.source === 'demo-emu') return prev;
        const nextConnected =
          typeof detail.connected === 'boolean'
            ? detail.connected
            : hasPayloadSignal
              ? true
              : prev.connected;
        const nextReconnecting =
          typeof detail.reconnecting === 'boolean' ? detail.reconnecting : Boolean(prev.reconnecting && !nextConnected);
        return {
          ...prev,
          connected: nextConnected,
          source: nextConnected
            ? detail.source ?? (prev.source === 'disconnected' ? 'android-bridge' : prev.source)
            : 'disconnected',
          adapterName:
            detail.adapterName ??
            (nextConnected || nextReconnecting ? prev.adapterName : null) ??
            (nextConnected ? 'ELM327 Android' : null),
          protocol: detail.protocol ?? prev.protocol ?? (nextConnected ? 'OBD-II Auto' : null),
          baudRate: detail.baudRate ?? prev.baudRate,
          dtcCodes: detail.dtcCodes ?? prev.dtcCodes,
          dtcCount: detail.dtcCodes ? detail.dtcCodes.length : prev.dtcCount,
          lastFrameAt: nextConnected ? Date.now() : prev.lastFrameAt,
          error: detail.error !== undefined ? detail.error : null,
          reconnecting: nextConnected ? false : nextReconnecting,
          reconnectAttempt:
            typeof detail.reconnectAttempt === 'number'
              ? detail.reconnectAttempt
              : nextConnected
                ? 0
                : prev.reconnectAttempt ?? 0,
          autoReconnect:
            typeof detail.autoReconnect === 'boolean' ? detail.autoReconnect : prev.autoReconnect ?? true,
          pollTier: nextConnected ? detail.pollTier ?? prev.pollTier : undefined,
          pollIntervalMs: nextConnected ? detail.pollIntervalMs ?? prev.pollIntervalMs : undefined,
          lastAddress: detail.lastAddress !== undefined ? detail.lastAddress : prev.lastAddress ?? null,
        };
      });
    };

    const handleNativeTpmsEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeTpmsStatus>).detail;
      if (!detail || typeof detail !== 'object') return;
      const isConnected = detail.connected !== false;
      if (detail.tiresBar) {
        mergeTelemetry({ tiresBar: detail.tiresBar as CarTelemetry['tiresBar'] });
      }
      setTpmsStatus((prev) => ({
        connected: isConnected,
        source: isConnected ? (detail.source ?? 'ble-tpms') : 'none',
        deviceName: detail.deviceName !== undefined ? detail.deviceName : prev.deviceName,
        lastFrameAt: isConnected ? (detail.lastFrameAt ?? Date.now()) : prev.lastFrameAt,
        error: detail.error !== undefined ? detail.error : null,
        reconnecting: isConnected
          ? false
          : typeof detail.reconnecting === 'boolean'
            ? detail.reconnecting
            : Boolean(prev.reconnecting),
        reconnectAttempt:
          typeof detail.reconnectAttempt === 'number'
            ? detail.reconnectAttempt
            : isConnected
              ? 0
              : prev.reconnectAttempt ?? 0,
        autoReconnect:
          typeof detail.autoReconnect === 'boolean' ? detail.autoReconnect : prev.autoReconnect ?? true,
        lastAddress: detail.lastAddress !== undefined ? detail.lastAddress : prev.lastAddress ?? null,
      }));
    };

    const handleNativeMcuEvent = (ev: Event) => {
      if (demoActiveRef.current) return;
      const detail = (ev as CustomEvent<{
        headlightsOn?: boolean | null;
        voltage12v?: number | null;
        outsideTempC?: number | null;
      }>).detail;
      if (!detail || typeof detail !== 'object') return;
      const patch: Partial<CarTelemetry> = {};
      if (typeof detail.headlightsOn === 'boolean') {
        patch.headlightsOn = detail.headlightsOn;
      }
      if (!canStatusRef.current.connected) {
        if (typeof detail.voltage12v === 'number' && Number.isFinite(detail.voltage12v)) {
          patch.voltage12v = detail.voltage12v;
        }
        if (typeof detail.outsideTempC === 'number' && Number.isFinite(detail.outsideTempC)) {
          patch.outsideTempC = detail.outsideTempC;
        }
      }
      if (Object.keys(patch).length > 0) {
        mergeTelemetry(patch);
      }
    };

    const handleNativeBleScanEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeObdBleScanState>).detail;
      if (!detail || typeof detail !== 'object') return;
      setBleScanState({
        scanning: Boolean(detail.scanning),
        devices: Array.isArray(detail.devices) ? sortNativeBleObdDevices(detail.devices) : [],
        permissionGranted: detail.permissionGranted,
        btEnabled: detail.btEnabled,
        bleHardware: detail.bleHardware,
        error: localizeBleScanStateError(detail),
      });
    };

    const handleNativeTpmsScanEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeTpmsScanState>).detail;
      if (!detail || typeof detail !== 'object') return;
      const sortedDevices = Array.isArray(detail.devices)
        ? [...detail.devices].sort(
            (a, b) =>
              Number(Boolean(b.tpmsLikely)) - Number(Boolean(a.tpmsLikely)) ||
              Number(Boolean(b.bonded)) - Number(Boolean(a.bonded)) ||
              (b.rssi ?? -120) - (a.rssi ?? -120),
          )
        : [];
      setTpmsScanState({
        scanning: Boolean(detail.scanning),
        devices: sortedDevices,
        permissionGranted: detail.permissionGranted,
        btEnabled: detail.btEnabled,
        bleHardware: detail.bleHardware,
        error: localizeBleScanStateError(detail),
      });
    };

    const unsubTelemetry = subscribeNativeEvent('telemetry', handleNativeEvent);
    const unsubCan = subscribeNativeEvent('can', handleNativeEvent);
    const unsubObd = subscribeNativeEvent('obd', handleNativeObdEvent);
    const unsubTpms = subscribeNativeEvent('tpms', handleNativeTpmsEvent);
    const unsubMcu = subscribeNativeEvent('mcu', handleNativeMcuEvent);
    const unsubBleScan = subscribeNativeEvent('obdBleScan', handleNativeBleScanEvent);
    const unsubTpmsScan = subscribeNativeEvent('tpmsScan', handleNativeTpmsScanEvent);
    return () => {
      unsubTelemetry();
      unsubCan();
      unsubObd();
      unsubTpms();
      unsubMcu();
      unsubBleScan();
      unsubTpmsScan();
    };
  }, [appendLog, canStatusRef, demoActiveRef, mergeTelemetry, recordSamples, setCanStatus, setObdState, setTpmsStatus]);

  const connectNativeObdTransport = useCallback(
    async (
      transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp',
      addressOrPort = 'auto',
    ): Promise<{ ok: boolean; error?: string }> => {
      const bridge = getNativeBridge();
      if (!bridge?.connectObdAsync && !bridge?.connectObd) {
        return { ok: false, error: t('Android Bridge недоступен в браузерном режиме') };
      }
      await disconnectCan();

      const labelMap = {
        'bt-spp': 'OBD-II Bluetooth (ELM327)',
        ble: 'OBD-II BLE (ELM327)',
        'usb-serial': 'OBD-II USB (ELM327)',
        tcp: 'OBD-II Wi-Fi (ELM327)',
      } as const;
      const sourceMap = {
        'bt-spp': 'android-bridge',
        ble: 'obd-ble',
        'usb-serial': 'obd-serial',
        tcp: 'obd-wifi',
      } as const;

      setCanStatus({
        ...INITIAL_CAN_STATUS,
        connected: false,
        source: sourceMap[transport],
        adapterName: labelMap[transport],
        error: t('Подключение к адаптеру ELM327...'),
      });

      const timeoutMs = transport === 'ble' ? 35_000 : 20_000;
      const res = bridge.connectObdAsync
        ? await awaitNativeOperation(
            (reqId) => bridge.connectObdAsync!(transport, addressOrPort, reqId),
            timeoutMs,
          )
        : await awaitNativeOperation(
            () => bridge.connectObd!(transport, addressOrPort),
            5_000,
          );

      if (res.status !== 'success') {
        const errMsg =
          localizeNativeObdError(res.code, res.reason || res.message) ??
          t('Не удалось подключиться ({})', transport);
        appendLog('err', errMsg, 'app');
        setCanStatus({
          ...INITIAL_CAN_STATUS,
          connected: false,
          source: 'disconnected',
          error: errMsg,
        });
        return { ok: false, error: errMsg };
      }

      const modStatus = parseBridgePayload<NativeModuleStatus>(bridge.getObdStatus?.());
      setCanStatus({
        connected: true,
        source: modStatus?.source ?? sourceMap[transport],
        adapterName: res.name || modStatus?.adapterName || labelMap[transport],
        protocol: res.protocol || modStatus?.protocol || 'OBD-II Auto',
        baudRate: modStatus?.baudRate ?? (transport === 'usb-serial' ? 38400 : null),
        dtcCount: null,
        dtcCodes: [],
        lastFrameAt: Date.now(),
        error: null,
      });

      if (res.vin || modStatus?.vin) {
        setObdState((prev) => ({
          ...prev,
          demo: false,
          vin: res.vin || modStatus?.vin || prev.vin,
        }));
      }

      appendLog(
        'mark',
        res.message || t('Подключено к {}', res.name || labelMap[transport]),
        'app',
      );
      await readDtc();
      return { ok: true };
    },
    [appendLog, disconnectCan, readDtc, setCanStatus, setObdState],
  );

  const connectWifiObd = useCallback(
    async (addressOrPort = '192.168.0.10:35000') => {
      const bridge = getNativeBridge();
      if (bridge?.connectObdAsync || bridge?.connectObd) {
        await connectNativeObdTransport('tcp', addressOrPort.trim() || '192.168.0.10:35000');
        return;
      }
      setCanStatus((prev) => ({
        ...prev,
        error: t('Wi-Fi ELM327 (TCP) доступен только в Android APK (браузер не поддерживает TCP-сокеты).'),
      }));
    },
    [connectNativeObdTransport, setCanStatus],
  );

  const refreshNativeBleScanState = useCallback(() => {
    const bridge = getNativeBridge();
    const raw = bridge?.getObdBleScanState?.();
    const parsed = parseBridgePayload<NativeObdBleScanState>(raw);
    if (parsed && typeof parsed === 'object') {
      setBleScanState({
        scanning: Boolean(parsed.scanning),
        devices: Array.isArray(parsed.devices) ? sortNativeBleObdDevices(parsed.devices) : [],
        permissionGranted: parsed.permissionGranted,
        btEnabled: parsed.btEnabled,
        bleHardware: parsed.bleHardware,
        error: localizeBleScanStateError(parsed),
      });
    }
  }, []);

  const rescanBleObd = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.startObdBleScan) return;
    setBlePickerError(null);
    const res = parseBridgePayload<{ status?: string; code?: string; reason?: string }>(
      bridge.startObdBleScan(),
    );
    if (res && res.status && res.status !== 'success') {
      setBlePickerError(
        localizeNativeObdError(res.code, res.reason) ??
          t('Не удалось запустить поиск BLE-устройств'),
      );
    }
    refreshNativeBleScanState();
  }, [refreshNativeBleScanState]);

  const stopBleScanObd = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopObdBleScan?.();
    refreshNativeBleScanState();
  }, [refreshNativeBleScanState]);

  const closeBlePicker = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopObdBleScan?.();
    setBleConnectingAddress(null);
    setBlePickerError(null);
    setBlePickerOpen(false);
  }, []);

  const selectBleObdDevice = useCallback(
    async (device: NativeObdBleScanDevice) => {
      const bridge = getNativeBridge();
      bridge?.stopObdBleScan?.();
      setBleConnectingAddress(device.address);
      setBlePickerError(null);
      const preferredTransport = device.recommendedTransport === 'bt-spp' ? 'bt-spp' : 'ble';
      const outcome = await connectNativeObdTransport(preferredTransport, device.address);
      setBleConnectingAddress(null);
      if (outcome.ok) {
        setBlePickerOpen(false);
      } else {
        setBlePickerError(outcome.error ?? t('Не удалось подключиться к BLE-адаптеру'));
      }
    },
    [connectNativeObdTransport],
  );

  const requestBleScanPermission = useCallback(async () => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    if (typeof bridge.requestPermissionAsync === 'function') {
      await awaitNativeOperation(
        (reqId) => bridge.requestPermissionAsync!('bluetooth', reqId),
        20_000,
      );
      const afterBtState = parseBridgePayload<NativeObdBleScanState>(
        bridge.getObdBleScanState?.(),
      );
      if (afterBtState?.permissionGranted !== true) {
        await awaitNativeOperation(
          (reqId) => bridge.requestPermissionAsync!('location', reqId),
          20_000,
        );
      }
    } else if (typeof bridge.requestAllRuntimePermissions === 'function') {
      bridge.requestAllRuntimePermissions();
    }
    rescanBleObd();
  }, [rescanBleObd]);

  const openBleBluetoothSettings = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.openSystemSettings?.('bluetooth');
  }, []);

  const openNativeBleObd = useCallback(async (): Promise<boolean> => {
    const bridge = getNativeBridge();
    if (!bridge?.connectObdAsync && !bridge?.connectObd) return false;
    if (typeof bridge.startObdBleScan === 'function') {
      setBlePickerError(null);
      setBleConnectingAddress(null);
      setBlePickerOpen(true);
      refreshNativeBleScanState();
      const scanRes = parseBridgePayload<{ status?: string; code?: string; reason?: string }>(
        bridge.startObdBleScan(),
      );
      if (scanRes && scanRes.status && scanRes.status !== 'success') {
        setBlePickerError(localizeNativeObdError(scanRes.code, scanRes.reason));
      }
      refreshNativeBleScanState();
      return true;
    }

    const adapters = parseBridgePayload<
      Array<{ transport: 'bt-spp' | 'ble' | 'usb-serial' | 'tcp'; addressOrPort: string; obdLikely?: boolean }>
    >(bridge.getObdAdapters?.());
    const preferred =
      adapters?.find((a) => (a.transport === 'bt-spp' || a.transport === 'ble') && a.obdLikely) ??
      adapters?.find((a) => a.transport === 'ble' || a.transport === 'bt-spp');
    await connectNativeObdTransport(preferred?.transport ?? 'ble', preferred?.addressOrPort ?? 'auto');
    return true;
  }, [connectNativeObdTransport, refreshNativeBleScanState]);

  const refreshNativeTpmsState = useCallback(() => {
    const bridge = getNativeBridge();
    const rawScan = parseBridgePayload<NativeTpmsScanState>(bridge?.getTpmsScanState?.());
    if (rawScan && typeof rawScan === 'object') {
      const sortedDevices = Array.isArray(rawScan.devices)
        ? [...rawScan.devices].sort(
            (a, b) =>
              Number(Boolean(b.tpmsLikely)) - Number(Boolean(a.tpmsLikely)) ||
              Number(Boolean(b.bonded)) - Number(Boolean(a.bonded)) ||
              (b.rssi ?? -120) - (a.rssi ?? -120),
          )
        : [];
      setTpmsScanState({
        scanning: Boolean(rawScan.scanning),
        devices: sortedDevices,
        permissionGranted: rawScan.permissionGranted,
        btEnabled: rawScan.btEnabled,
        bleHardware: rawScan.bleHardware,
        error: localizeBleScanStateError(rawScan),
      });
    }
    const rawStatus = parseBridgePayload<NativeTpmsStatus>(bridge?.getTpmsStatus?.());
    if (rawStatus && typeof rawStatus === 'object') {
      setTpmsStatus((prev) => ({
        ...prev,
        connected: Boolean(rawStatus.connected),
        source: rawStatus.connected ? (rawStatus.source ?? 'ble-tpms') : 'none',
        deviceName: rawStatus.deviceName ?? prev.deviceName,
        lastFrameAt: rawStatus.lastFrameAt ?? prev.lastFrameAt,
        error: rawStatus.error ?? null,
        reconnecting: Boolean(rawStatus.reconnecting),
        reconnectAttempt: rawStatus.reconnectAttempt ?? 0,
        autoReconnect: rawStatus.autoReconnect ?? prev.autoReconnect ?? true,
        lastAddress: rawStatus.lastAddress ?? prev.lastAddress ?? null,
      }));
    }
  }, [setTpmsStatus]);

  const startTpmsScan = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.startTpmsBleScan) return;
    bridge.startTpmsBleScan();
    refreshNativeTpmsState();
  }, [refreshNativeTpmsState]);

  const stopTpmsScan = useCallback(() => {
    const bridge = getNativeBridge();
    bridge?.stopTpmsBleScan?.();
    refreshNativeTpmsState();
  }, [refreshNativeTpmsState]);

  const setObdAutoReconnectEnabled = useCallback(
    (enabled: boolean) => {
      getNativeBridge()?.setObdAutoReconnect?.(enabled);
      setCanStatus((prev) => ({
        ...prev,
        autoReconnect: enabled,
        ...(enabled ? {} : { reconnecting: false }),
      }));
    },
    [setCanStatus],
  );

  const triggerObdReconnect = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.triggerObdReconnect) return;
    const raw = bridge.triggerObdReconnect();
    if (raw === undefined || raw === null) return;
    const res = parseBridgeOperationResult(raw);
    if (res.status !== 'success') {
      const errMsg = localizeNativeObdError(res.code, res.reason) ?? res.reason ?? null;
      if (errMsg) {
        setCanStatus((prev) => ({ ...prev, error: errMsg }));
      }
    }
  }, [setCanStatus]);

  const setTpmsAutoReconnectEnabled = useCallback(
    (enabled: boolean) => {
      getNativeBridge()?.setTpmsAutoReconnect?.(enabled);
      setTpmsStatus((prev) => ({
        ...prev,
        autoReconnect: enabled,
        ...(enabled ? {} : { reconnecting: false }),
      }));
    },
    [setTpmsStatus],
  );

  const triggerTpmsReconnect = useCallback(() => {
    const bridge = getNativeBridge();
    if (!bridge?.triggerTpmsReconnect) return;
    const raw = bridge.triggerTpmsReconnect();
    if (raw === undefined || raw === null) return;
    const res = parseBridgeOperationResult(raw);
    if (res.status !== 'success') {
      const errMsg = localizeNativeObdError(res.code, res.reason) ?? res.reason ?? null;
      if (errMsg) {
        setTpmsStatus((prev) => ({ ...prev, error: errMsg }));
      }
    }
  }, [setTpmsStatus]);

  const connectNativeTpmsDevice = useCallback(
    async (address = 'auto'): Promise<{ ok: boolean; error?: string }> => {
      const bridge = getNativeBridge();
      if (!bridge?.connectBleTpmsAsync && !bridge?.connectBleTpms) {
        return { ok: false, error: t('Нативный модуль BLE TPMS недоступен') };
      }
      bridge.stopTpmsBleScan?.();
      setTpmsStatus((prev) => ({
        ...prev,
        connected: false,
        source: 'none',
        error: t('Подключение к BLE TPMS...'),
      }));

      const res = bridge.connectBleTpmsAsync
        ? await awaitNativeOperation((reqId) => bridge.connectBleTpmsAsync!(address, reqId), 20_000)
        : await awaitNativeOperation(() => bridge.connectBleTpms!(address), 10_000);

      if (res.status !== 'success') {
        const errMsg =
          localizeNativeObdError(res.code, res.reason || res.message) ??
          t('Не удалось подключить BLE TPMS');
        setTpmsStatus((prev) => ({
          ...prev,
          connected: false,
          source: 'none',
          error: errMsg,
        }));
        return { ok: false, error: errMsg };
      }

      const fresh = parseBridgePayload<NativeTpmsStatus>(bridge.getTpmsStatus?.());
      setTpmsStatus((prev) => ({
        connected: fresh?.connected ?? true,
        source: 'ble-tpms',
        deviceName: res.name || fresh?.deviceName || prev.deviceName || 'BLE TPMS',
        lastFrameAt: fresh?.lastFrameAt ?? Date.now(),
        error: null,
        reconnecting: false,
        reconnectAttempt: 0,
        autoReconnect: fresh?.autoReconnect ?? prev.autoReconnect ?? true,
        lastAddress: res.address || fresh?.lastAddress || (address !== 'auto' ? address : prev.lastAddress ?? null),
      }));
      if (fresh?.tiresBar) {
        mergeTelemetry({ tiresBar: fresh.tiresBar as CarTelemetry['tiresBar'] });
      }
      appendLog('mark', res.message || t('Подключён Bluetooth TPMS: {}', res.name || 'BLE TPMS'), 'app');
      return { ok: true };
    },
    [appendLog, mergeTelemetry, setTpmsStatus],
  );

  return {
    blePickerOpen,
    bleScanState,
    tpmsScanState,
    bleConnectingAddress,
    blePickerError,
    refreshNativeBleScanState,
    closeBlePicker,
    rescanBleObd,
    stopBleScanObd,
    selectBleObdDevice,
    requestBleScanPermission,
    openBleBluetoothSettings,
    openNativeBleObd,
    connectNativeObdTransport,
    connectWifiObd,
    setObdAutoReconnectEnabled,
    triggerObdReconnect,
    refreshNativeTpmsState,
    startTpmsScan,
    stopTpmsScan,
    connectNativeTpmsDevice,
    setTpmsAutoReconnectEnabled,
    triggerTpmsReconnect,
  };
}
