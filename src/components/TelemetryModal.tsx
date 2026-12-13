import React, { Suspense, lazy, useEffect } from 'react';
import type {
  CanBusStatus,
  CustomPidDef,
  ObdDemoScenario,
  ObdDiagnosticsState,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import type { ObdConsoleTab } from './ObdTelemetryConsole';
import { t, useLang } from '../utils/i18n';

const ObdTelemetryConsole = lazy(() =>
  import('./ObdTelemetryConsole').then((m) => ({ default: m.ObdTelemetryConsole })),
);

interface TelemetryModalProps {
  open: boolean;
  onClose: () => void;
  canStatus: CanBusStatus;
  obdState: ObdDiagnosticsState;
  customPids: CustomPidDef[];
  tempUnit: TempUnit;
  thresholds: SafetySettings['obdThresholds'];
  obdAlertsEnabled: boolean;
  initialTab?: ObdConsoleTab;
  demoScenario?: ObdDemoScenario;
  onChangeDemoScenario?: (scenario: ObdDemoScenario) => void;
  onStartDemo: () => void;
  onToggleDemo: () => void;
  onConnectSerialObd: () => void;
  onConnectBleObd: () => void;
  onConnectWifiObd?: () => void;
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
  useLang();
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 bg-black/70 flex items-stretch justify-stretch p-2 sm:p-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('Диагностика OBD-II и телеметрия')}
    >
      <div
        className="w-full h-full bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-3 sm:p-4 lg:p-5 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
              {t('Загрузка диагностики OBD-II…')}
            </div>
          }
        >
          <ObdTelemetryConsole {...consoleProps} onClose={onClose} />
        </Suspense>
      </div>
    </div>
  );
};
