import React from 'react';
import type {
  CanBusStatus,
  CustomPidDef,
  ObdDiagnosticsState,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import { ObdTelemetryConsole } from './ObdTelemetryConsole';

interface TelemetryModalProps {
  open: boolean;
  onClose: () => void;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  customPids: CustomPidDef[];
  tempUnit: TempUnit;
  thresholds: SafetySettings['obdThresholds'];
  obdAlertsEnabled: boolean;
  onStartDemo: () => void;
  onToggleDemo: () => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onDisconnectCan: () => void;
  onReadDtc: () => void;
  onClearDtc: () => void;
  onReadFreezeFrame: () => void;
  onSendRawCommand: (cmd: string) => Promise<string>;
  onClearLog: () => void;
  onToggleShowPoll: () => void;
  onUpdateCustomPids: (updater: (prev: CustomPidDef[]) => CustomPidDef[]) => void;
}

export const TelemetryModal: React.FC<TelemetryModalProps> = ({
  open,
  onClose,
  ...consoleProps
}) => {
  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[92%] max-h-[820px] bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <ObdTelemetryConsole {...consoleProps} onClose={onClose} />
      </div>
    </div>
  );
};
