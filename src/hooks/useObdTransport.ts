import {publishBodyPid} from '../utils/bodyPid';
import { resolveMonitorStatus } from '../utils/vehicleStability';
import { sensorKey } from '../utils/engineIntel';
import { extractCustomPidBytes,evalPidFormula } from '../utils/obdDiagnostics';
import {isHostForeground} from './useHostForeground';
import { freezeFrameBytes, freezeFrameCode } from '../utils/freezeFrame';
import { useCallback, useEffect, useRef } from 'react';
import { EMPTY_TELEMETRY, INITIAL_TPMS_STATUS } from '../data/defaults';
import type { ObdLogEntry } from '../types/launcher';
import { t } from '../utils/i18n';
import {
  awaitNativeOperation,
  getNativeBridge,
  sendBridgeCommand,
} from '../utils/nativeBridge';
import {
  convTemp,
  FREEZE_FRAME_PIDS,
  isAllowedObdRawCommand,
  normalizeObdRawCommand,
  obMsgs,
  parseDtcService,
  parseMilAndReadiness,
  parseVinFromRaw,
  tempUnitLabel,
} from '../utils/obdDiagnostics';
import { applyDemoCanCommand, useObdDemoEngine } from './obd/obdDemoEngine';
import {
  localizeBleScanStateError,
  localizeNativeObdError,
  mapNativeObdPidsToTelemetry,
  useObdNativeTransport,
} from './obd/obdNativeTransport';
import {
  classifyObdPollingTier,
  closeObdOnVisibilityPause,
  computeAdaptiveObdPollPlan,
  isObdVehicleStationary,
  OBD_POLL_THRESHOLDS,
  type AdaptiveObdPollInput,
  type AdaptiveObdPollPlan,
  type ObdPollingTier,
} from './obd/obdPolling';
import {
  connectWebBleObd,
  connectWebBleTpms,
  formatBleErrorMessage,
  isBluetoothBlockedByPolicy,
  type BluetoothGattCharacteristicLike,
  type BluetoothGattServerLike,
  type ObdTransport,
} from './obd/obdWebBle';
import {
  connectWebSerialObd,
  openWebSocketCan,
  type SerialPortLike,
} from './obd/obdWebSerialWs';
import type { UseVehicleBridgeOptions, useObdAlerts } from './useObdAlerts';
import type { useObdState } from './useObdState';

export {
  applyDemoCanCommand,
  classifyObdPollingTier,
  closeObdOnVisibilityPause,
  computeAdaptiveObdPollPlan,
  formatBleErrorMessage,
  isBluetoothBlockedByPolicy,
  isObdVehicleStationary,
  localizeBleScanStateError,
  localizeNativeObdError,
  mapNativeObdPidsToTelemetry,
  OBD_POLL_THRESHOLDS,
  type AdaptiveObdPollInput,
  type AdaptiveObdPollPlan,
  type BluetoothGattCharacteristicLike,
  type BluetoothGattServerLike,
  type ObdPollingTier,
  type ObdTransport,
  type SerialPortLike,
};

export interface UseObdTransportDeps {
  optionsRef: { readonly current: UseVehicleBridgeOptions };
  alerts: ReturnType<typeof useObdAlerts>;
  state: ReturnType<typeof useObdState>;
  isDemoActiveRef: { current: () => boolean };
  hasActiveTransportRef: { current: () => boolean };
}

export function useObdTransport({
  optionsRef,
  alerts,
  state,
  isDemoActiveRef,
  hasActiveTransportRef,
}: UseObdTransportDeps) {
  const {
    setTelemetry,
    setCanStatus,
    canStatusRef,
    setTpmsStatus,
    setObdState,
    appendLog,
    recordSamples,
    mergeTelemetry,
    resetSessionState,
  } = state;
  const { notifyDtcCodes, clearDriftAlertCooldowns } = alerts;

  const wsRef = useRef<WebSocket | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollEpochRef = useRef<number>(0);
  const pollInFlightRef = useRef<boolean>(false);
  const transportRef = useRef<ObdTransport | null>(null);
  const bleTpmsCloseRef = useRef<(() => void) | null>(null);

  const execObdCommandRef = useRef<
    (cmd: string, src?: ObdLogEntry['src'], timeoutMs?: number) => Promise<string>
  >(async () => '');
  const readDtcRef = useRef<() => Promise<void>>(async () => {});
  const disconnectCanRef = useRef<() => Promise<void>>(async () => {});

  const stopPollTimer = useCallback(() => {
    pollEpochRef.current += 1;
    pollInFlightRef.current = false;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const demoEngine = useObdDemoEngine({
    optionsRef,
    state,
    clearDriftAlertCooldowns,
    pollTimerRef,
    pollEpochRef,
    pollInFlightRef,
    stopPollTimer,
    execObdCommandRef,
    readDtcRef,
    disconnectCanRef,
  });

  const { demoActiveRef, demoEmuRef, resetDemoState } = demoEngine;

  isDemoActiveRef.current = () => demoActiveRef.current;
  hasActiveTransportRef.current = () => transportRef.current !== null;

  const execObdCommand = useCallback(
    async (cmd: string, src: ObdLogEntry['src'] = 'app', timeoutMs?: number): Promise<string> => {
      const cleanCmd = cmd.trim().toUpperCase();
      if (!cleanCmd) return '';
      appendLog('tx', cleanCmd, src);

      try {
        let raw = '';
        const nativeBridge = getNativeBridge();
        if (demoActiveRef.current) {
          raw = demoEmuRef.current.execCommand(cleanCmd);
        } else if (transportRef.current) {
          raw = await transportRef.current.sendCmd(cleanCmd, timeoutMs);
        } else if (nativeBridge?.sendObdRawAsync) {
          const opRes = await awaitNativeOperation(
            (reqId) => nativeBridge.sendObdRawAsync!(cleanCmd, reqId),
            Math.max(4_000, (timeoutMs ?? 2_200) + 1_500),
          );
          raw =
            opRes.status === 'success' && typeof opRes.response === 'string'
              ? opRes.response
              : opRes.code === 'OBD_TIMEOUT' || opRes.code === 'ASYNC_TIMEOUT'
                ? 'TIMEOUT'
                : opRes.status === 'rejected'
                  ? 'REJECTED'
                  : opRes.status === 'unavailable'
                    ? 'NOT_CONNECTED'
                    : 'ERROR';
        } else if (nativeBridge?.sendObdRaw) {
          const nativeRes = await nativeBridge.sendObdRaw(cleanCmd);
          raw = typeof nativeRes === 'string' ? nativeRes : '';
        } else {
          appendLog('err', t('Адаптер OBD-II не подключён'), src);
          return '';
        }

        const formatted = raw.replace(/>/g, '').trim() || 'OK';
        if (/TIMEOUT|ERROR|REJECTED|NOT_CONNECTED/i.test(formatted)) {
          appendLog('err', formatted, src);
        } else {
          appendLog('rx', formatted, src);
        }
        if (!demoActiveRef.current && (!transportRef.current || src !== 'poll')) {
          publishBodyPid(raw,cleanCmd,optionsRef.current.customPids);
        }
        return raw;
      } catch (err) {
        const msg = err instanceof Error ? err.message : t('Ошибка обмена OBD-II');
        appendLog('err', msg, src);
        return '';
      }
    },
    [appendLog, demoActiveRef, demoEmuRef],
  );
  execObdCommandRef.current = execObdCommand;

  const dtcTransportKeyRef=useRef('');
  const diagnosticsEpoch=useRef(0);
  const ffRequest=useRef<number|null>(null);
  const dtcRequest=useRef<number|null>(null);
  const resetDiagnosticEpoch=useCallback(()=>{
    diagnosticsEpoch.current++;ffRequest.current=null;dtcRequest.current=null;
    setObdState(prev=>prev.ffBusy||prev.dtcBusy?{...prev,ffBusy:false,dtcBusy:false}:prev);
  },[setObdState]);
  const diagnosticConnection=useRef({connected:false,source:'',adapterName:null as string|null});
  useEffect(()=>{
    const prev=diagnosticConnection.current,next=state.canStatus;
    if(prev.connected&&(!next.connected||prev.source!==next.source||prev.adapterName!==next.adapterName)){
      resetDiagnosticEpoch();lastVerifiedDtcRef.current=null;
    }
    diagnosticConnection.current={connected:next.connected,source:next.source,adapterName:next.adapterName};
  },[state.canStatus.connected,state.canStatus.source,state.canStatus.adapterName,resetDiagnosticEpoch]);
  const lastVerifiedDtcRef=useRef<import('../types/launcher').ObdDtcGroups|null>(null);
  const disconnectCan = useCallback(async () => {
    resetDiagnosticEpoch();lastVerifiedDtcRef.current=null;
    stopPollTimer();
    resetDemoState();

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore WS close errors
      }
      wsRef.current = null;
    }

    if (transportRef.current) {
      try {
        await transportRef.current.close();
      } catch {
        // Ignore transport close errors
      }
      transportRef.current = null;
    }

    try {
      getNativeBridge()?.disconnectObd?.();
    } catch {
      // Ignore native bridge disconnect errors
    }

    resetSessionState();
  }, [resetDemoState, resetSessionState, stopPollTimer,resetDiagnosticEpoch]);
  disconnectCanRef.current = disconnectCan;

  const readFreezeFrame = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    if(ffRequest.current!==null)return;
    const epoch=diagnosticsEpoch.current;ffRequest.current=epoch;
    const valid=()=>epoch===diagnosticsEpoch.current;
    setObdState((prev) => ({ ...prev, ffBusy: true }));
    try {
      const raw02 = await execObdCommand('020200', 'app');
      if(!valid())return;
      const clean02 = raw02.replace(/>/g, '').trim();
      if (!clean02 || /TIMEOUT|ERROR|UNABLE|NOT_CONNECTED/i.test(clean02)) {
        setObdState((prev) => ({ ...prev, ffBusy: false }));
        return;
      }
      const result=freezeFrameCode(raw02);
      if(!result.confirmed){setObdState(prev=>({...prev,ffBusy:false}));return;}
      if(!result.code){setObdState(prev=>({...prev,ff:{none:true},ffBusy:false}));return;}
      const code=result.code;
      const vals: Array<[string, string]> = [];
      const tu = optionsRef.current.tempUnit ?? 'c';

      for (const [pid, label, unit, fn, dec, isTemp] of FREEZE_FRAME_PIDS) {
        const raw = await execObdCommand(`02${pid}00`, 'app');
        if(!valid())return;
        const bytes=freezeFrameBytes(raw,pid);
        if(!bytes?.length)continue;
        const rawVal = fn(bytes);
        if (!Number.isFinite(rawVal)) continue;
        const displayVal = isTemp ? convTemp(rawVal, tu) : rawVal;
        const displayUnit = isTemp ? tempUnitLabel(tu) : unit ? t(unit) : '';
        vals.push([
          t(label),
          displayUnit ? `${displayVal.toFixed(dec)} ${displayUnit}` : displayVal.toFixed(dec),
        ]);
      }

      setObdState((prev) => ({
        ...prev,
        ff: { code, vals, at:Date.now() },
        ffBusy: false,
      }));
    } catch {
      if(valid())setObdState((prev) => ({ ...prev, ffBusy: false }));
    } finally { if(ffRequest.current===epoch)ffRequest.current=null; }
  }, [demoActiveRef, execObdCommand, optionsRef, setObdState]);

  const readDtc = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    if(dtcRequest.current!==null)return;
    const epoch=diagnosticsEpoch.current;dtcRequest.current=epoch;
    const valid=()=>epoch===diagnosticsEpoch.current;
    setObdState((prev) => ({ ...prev, dtcBusy: true }));
    try {
      const raw0101 = await execObdCommand('0101', 'app');
      if(!valid())return;
      const raw03 = await execObdCommand('03', 'app');
      if(!valid())return;
      const raw07 = await execObdCommand('07', 'app');
      if(!valid())return;
      const raw0A = await execObdCommand('0A', 'app');
      if(!valid())return;

      const parsedMil = await resolveMonitorStatus(
        raw0101, () => valid() && isHostForeground(), () => execObdCommand('0101', 'app'),
      );
      if (!valid()) return;
      const isCan = demoActiveRef.current || /CAN|15765/i.test(canStatusRef.current.protocol ?? '') ? true : null;
      const verified = [raw03,raw07,raw0A].map((raw,i)=>obMsgs(raw).some(msg=>msg.startsWith(['43','47','4A'][i])));
      const transportKey=JSON.stringify([canStatusRef.current.source,canStatusRef.current.adapterName,canStatusRef.current.protocol,demoActiveRef.current]);
      if(dtcTransportKeyRef.current!==transportKey){lastVerifiedDtcRef.current=null;dtcTransportKeyRef.current=transportKey;}
      const prev=lastVerifiedDtcRef.current;
      const st=verified[0]?parseDtcService(raw03,'43',isCan):prev?.st??[];
      const pe=verified[1]?parseDtcService(raw07,'47',isCan):prev?.pe??[];
      const pm=verified[2]?parseDtcService(raw0A,'4A',isCan):prev?.pm??[];
      const verification={st:verified[0],pe:verified[1],pm:verified[2]};
      lastVerifiedDtcRef.current={st,pe,pm,at:Date.now(),verified:verification};
      const allCodes = Array.from(new Set([...st, ...pe, ...pm]));

      setObdState((prev) => ({
        ...prev,
        mil: parsedMil?.mil ?? null,
        readiness: parsedMil?.readiness ?? null,
        dtc: { st, pe, pm, at: Date.now(), verified:verification },
        dtcBusy: false,
      }));

      setCanStatus((prev) => ({
        ...prev,
        dtcCodes: allCodes,
        dtcCount: allCodes.length > 0 || verified.every(Boolean) ? allCodes.length : null,
        lastFrameAt: Date.now(),
      }));

      notifyDtcCodes(allCodes);

      if (st.length > 0) {
        void readFreezeFrame();
      } else if(verified[0]) {
        setObdState((prev) => ({ ...prev, ff: { none: true } }));
      }
    } catch {
      if(valid()){
        setObdState((prev) => ({ ...prev, dtcBusy: false, dtc: {
          st: prev.dtc?.st ?? [], pe: prev.dtc?.pe ?? [], pm: prev.dtc?.pm ?? [],
          at: Date.now(), verified: {st:false,pe:false,pm:false},
        } }));
        setCanStatus(prev => ({...prev, dtcCount: prev.dtcCount ? prev.dtcCount : null}));
      }
    } finally { if(dtcRequest.current===epoch)dtcRequest.current=null; }
  }, [canStatusRef, demoActiveRef, execObdCommand, notifyDtcCodes, readFreezeFrame, setCanStatus, setObdState]);
  readDtcRef.current = readDtc;

  const clearDtc = useCallback(async () => {
    const bridge = getNativeBridge();
    const hasNativeObd = Boolean(bridge?.sendObdRawAsync || bridge?.sendObdRaw);
    if (!demoActiveRef.current && !transportRef.current && !hasNativeObd) return;
    if(dtcRequest.current!==null||ffRequest.current!==null)return;
    const epoch=diagnosticsEpoch.current;dtcRequest.current=epoch;
    setObdState((prev) => ({ ...prev, dtcBusy: true }));
    try {
      const raw04 = await execObdCommand('04', 'app');
      if(epoch!==diagnosticsEpoch.current)return;
      if (!obMsgs(raw04).some(msg => msg.startsWith('44'))) {
        appendLog('err', t('Команда сброса DTC отклонена или адаптер не подключён'), 'app');
        setObdState((prev) => ({ ...prev, dtcBusy: false }));
        return;
      }
      // A positive reset is not evidence that permanent DTCs or MIL are gone.
      // Read the actual ECU state instead of showing invented empty groups.
      dtcRequest.current=null;
      await readDtc();
    } catch {
      if(epoch===diagnosticsEpoch.current)setObdState((prev) => ({ ...prev, dtcBusy: false }));
    } finally {if(dtcRequest.current===epoch)dtcRequest.current=null;}
  }, [appendLog, demoActiveRef, execObdCommand, readDtc, setObdState]);

  // Only explicitly configured diagnostic reads, on the adapter's current header.
  useEffect(()=>{
    if(!state.canStatus?.connected || !optionsRef.current.customPids?.some(c=>c.enabled&&sensorKey(c.name)))return;
    let busy=false,stopped=false,index=0;
    const timer=window.setInterval(async()=>{
      if(stopped||busy||demoActiveRef.current||transportRef.current||!isHostForeground()||!getNativeBridge()?.sendObdRawAsync)return;
      const list=optionsRef.current.customPids?.filter(c=>c.enabled&&!c.header&&sensorKey(c.name)&&/^(?:01[0-9A-F]{2}|21[0-9A-F]{2}|22[0-9A-F]{4})$/i.test(c.cmd))??[];
      if(!list.length)return;
      const cp=list[index++%list.length],cmd=cp.cmd.toUpperCase();
      busy=true;
      try{
        const raw=await execObdCommand(cmd,'poll');
        const bytes=extractCustomPidBytes(raw,cmd);
        if(!stopped&&bytes?.length)recordSamples({['custom:'+cp.id]:evalPidFormula(cp.formula,bytes)});
      }finally{busy=false}
    },4000);
    return ()=>{stopped=true;window.clearInterval(timer)};
  },[state.canStatus.connected,optionsRef.current.customPids,execObdCommand,recordSamples]);

  const sendRawObdCommand = useCallback(
    async (cmd: string): Promise<string> => {
      const trimmed = cmd.trim();
      if (!trimmed) return '';
      if(/^(?:ENGINE|FILL|MD)\b/i.test(trimmed)){
        if(demoActiveRef.current)return 'REJECTED';
        const message=state.engine.command(trimmed);
        appendLog('mark',message);
        return message;
      }
      const clean = normalizeObdRawCommand(trimmed);
      if (!clean || !isAllowedObdRawCommand(clean)) {
        appendLog('tx', trimmed.replace(/[\r\n]+/g, ' ').toUpperCase(), 'app');
        appendLog(
          'err',
          t('Команда отклонена allowlist (разрешены безопасные AT и режимы 01–04, 07, 09, 0A, 21, 22)'),
          'app',
        );
        return 'REJECTED';
      }
      const res = await execObdCommand(clean, 'app');
      if(clean.startsWith('06')&&!demoActiveRef.current){
        for(const row of state.engine.record(res,clean.slice(2)))appendLog('mark',row);
        setObdState(prev=>({...prev,engineReport:()=>state.engine.report()}));
      }
      if (clean === '04') {
        if(obMsgs(res).some(msg=>msg.startsWith('44'))) await readDtc();
      } else if (clean === '0902') {
        const vin = parseVinFromRaw(res);
        if (vin) setObdState((prev) => ({ ...prev, vin }));
      } else if (clean === '0101') {
        const parsed = parseMilAndReadiness(res);
        if (parsed) setObdState((prev) => ({ ...prev, mil: parsed.mil, readiness: parsed.readiness }));
      }
      return res;
    },
    [appendLog, execObdCommand, readDtc, setObdState,state.engine],
  );

  const nativeTransport = useObdNativeTransport({
    state,
    demoActiveRef,
    disconnectCan,
    readDtc,
  });

  const {
    connectNativeObdTransport,
    openNativeBleObd,
    connectNativeTpmsDevice,
    startTpmsScan,
    refreshNativeBleScanState,
    refreshNativeTpmsState,
  } = nativeTransport;

  const connectWsCan = useCallback(
    (url: string) => {
      void disconnectCan();
      openWebSocketCan({
        url,
        wsRef,
        setCanStatus,
        appendLog,
        mergeTelemetry,
        recordSamples,
      });
    },
    [appendLog, disconnectCan, mergeTelemetry, recordSamples, setCanStatus],
  );

  const connectSerialObd = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectObdAsync || bridge?.connectObd) {
      await connectNativeObdTransport('usb-serial', 'auto');
      return;
    }
    await connectWebSerialObd({
      optionsRef,
      disconnectCan,
      stopPollTimer,
      execObdCommand,
      readDtc,
      recordSamples,
      mergeTelemetry,
      setCanStatus,
      setObdState,
      transportRef,
      pollTimerRef,
      pollEpochRef,
      pollInFlightRef,
    });
  }, [
    connectNativeObdTransport,
    disconnectCan,
    execObdCommand,
    mergeTelemetry,
    optionsRef,
    readDtc,
    recordSamples,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const connectBleObd = useCallback(async () => {
    const handledNative = await openNativeBleObd();
    if (handledNative) return;
    await connectWebBleObd({
      disconnectCan,
      stopPollTimer,
      execObdCommand,
      appendLog,
      recordSamples,
      mergeTelemetry,
      setCanStatus,
      setObdState,
      transportRef,
      pollTimerRef,
      pollEpochRef,
      pollInFlightRef,
    });
  }, [
    appendLog,
    disconnectCan,
    execObdCommand,
    mergeTelemetry,
    openNativeBleObd,
    recordSamples,
    setCanStatus,
    setObdState,
    stopPollTimer,
  ]);

  const disconnectBleTpms = useCallback(() => {
    if (bleTpmsCloseRef.current) {
      try {
        bleTpmsCloseRef.current();
      } catch {
        // Ignore BLE TPMS close errors
      }
      bleTpmsCloseRef.current = null;
    }
    try {
      getNativeBridge()?.disconnectBleTpms?.();
    } catch {
      // Ignore native disconnect errors
    }
    setTpmsStatus((prev) => ({
      ...INITIAL_TPMS_STATUS,
      autoReconnect: prev.autoReconnect ?? true,
      lastAddress: prev.lastAddress ?? null,
    }));
    setTelemetry((prev) => ({
      ...prev,
      tiresBar: EMPTY_TELEMETRY.tiresBar,
    }));
  }, [setTelemetry, setTpmsStatus]);

  const connectBleTpms = useCallback(async () => {
    const bridge = getNativeBridge();
    if (bridge?.connectBleTpmsAsync || bridge?.connectBleTpms) {
      const outcome = await connectNativeTpmsDevice('auto');
      if (!outcome.ok && bridge.startTpmsBleScan) {
        startTpmsScan();
      }
      return;
    }
    await connectWebBleTpms({
      bleTpmsCloseRef,
      mergeTelemetry,
      setTpmsStatus,
      appendLog,
    });
  }, [appendLog, connectNativeTpmsDevice, mergeTelemetry, setTpmsStatus, startTpmsScan]);

  const sendCanCommand = useCallback(
    (command: string, payload?: unknown): boolean => {
      if (demoActiveRef.current && applyDemoCanCommand(command, payload, mergeTelemetry, appendLog)) {
        return true;
      }

      if (sendBridgeCommand(command, payload)) {
        return true;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'can_command', command, payload }));
        return true;
      }
      return false;
    },
    [appendLog, demoActiveRef, mergeTelemetry],
  );

  useEffect(() => {
    const handlePause = (reason: 'hidden' | 'pagehide') => {
      if (getNativeBridge()) return;
      void closeObdOnVisibilityPause({
        reason,
        hasActiveTransport: () => transportRef.current !== null || wsRef.current !== null,
        disconnectCan,
        hasBleTpms: () => bleTpmsCloseRef.current !== null,
        disconnectBleTpms,
        isDemoActive: () => demoActiveRef.current,
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handlePause('hidden');
      } else if (document.visibilityState === 'visible') {
        refreshNativeBleScanState();
        refreshNativeTpmsState();
      }
    };
    const onWindowFocus = () => {
      refreshNativeBleScanState();
      refreshNativeTpmsState();
    };
    const onPageHide = () => {
      handlePause('pagehide');
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', onPageHide);
      stopPollTimer();
      if (wsRef.current) wsRef.current.close();
      if (transportRef.current) void transportRef.current.close();
      if (bleTpmsCloseRef.current) bleTpmsCloseRef.current();
    };
  }, [
    demoActiveRef,
    disconnectBleTpms,
    disconnectCan,
    refreshNativeBleScanState,
    refreshNativeTpmsState,
    stopPollTimer,
  ]);

  return {
    demoScenario: demoEngine.demoScenario,
    setDemoScenario: demoEngine.setDemoScenario,
    blePickerOpen: nativeTransport.blePickerOpen,
    bleScanState: nativeTransport.bleScanState,
    tpmsScanState: nativeTransport.tpmsScanState,
    bleConnectingAddress: nativeTransport.bleConnectingAddress,
    blePickerError: nativeTransport.blePickerError,
    closeBlePicker: nativeTransport.closeBlePicker,
    rescanBleObd: nativeTransport.rescanBleObd,
    stopBleScanObd: nativeTransport.stopBleScanObd,
    selectBleObdDevice: nativeTransport.selectBleObdDevice,
    requestBleScanPermission: nativeTransport.requestBleScanPermission,
    openBleBluetoothSettings: nativeTransport.openBleBluetoothSettings,
    connectWsCan,
    connectSerialObd,
    connectBleObd,
    connectWifiObd: nativeTransport.connectWifiObd,
    connectNativeObdTransport: nativeTransport.connectNativeObdTransport,
    setObdAutoReconnectEnabled: nativeTransport.setObdAutoReconnectEnabled,
    triggerObdReconnect: nativeTransport.triggerObdReconnect,
    refreshNativeTpmsState: nativeTransport.refreshNativeTpmsState,
    startTpmsScan: nativeTransport.startTpmsScan,
    stopTpmsScan: nativeTransport.stopTpmsScan,
    connectNativeTpmsDevice: nativeTransport.connectNativeTpmsDevice,
    setTpmsAutoReconnectEnabled: nativeTransport.setTpmsAutoReconnectEnabled,
    triggerTpmsReconnect: nativeTransport.triggerTpmsReconnect,
    connectBleTpms,
    disconnectBleTpms,
    startDemoObd: demoEngine.startDemoObd,
    toggleDemoObd: demoEngine.toggleDemoObd,
    disconnectCan,
    sendCanCommand,
    readDtc,
    clearDtc,
    readFreezeFrame,
    sendRawObdCommand,
  };
}
