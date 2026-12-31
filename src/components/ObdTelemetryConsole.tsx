import {FeatureHelp} from './FeatureHelp';
import { isDtcReadIncomplete } from '../utils/dtcVerification';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FlaskConical,
  Minus,
  OctagonAlert,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Usb,
  X,
} from 'lucide-react';
import {
  BluetoothSolid,
  CpuSolid,
  GaugeSolid,
  WifiSolid,
  WrenchSolid,
} from './icons/SolidIcons';
import { DEFAULT_CUSTOM_PID_PRESETS } from '../data/settingsCatalog';
import type {
  CanBusStatus,
  CustomPidDef,
  ObdDemoScenario,
  ObdDiagnosticsState,
  ObdThresholdKey,
  SafetySettings,
  TempUnit,
} from '../types/launcher';
import {
  convTemp,
  evalPidFormula,
  evaluateObdMetricLevel,
  exportObdReport,
  HERO_OBD_PIDS,
  OBD_PID_BY_KEY,
  OBD_PIDS,
  tempUnitLabel,
} from '../utils/obdDiagnostics';
import {
  analyzeDtcSet,
  analyzeTelemetryDrift,
  type DtcDetailedGuide,
  getDtcDetailedGuide,
} from '../utils/obdSmartDiagnostics';
import { copyDiagnosticText, exportDiagnosticReportFile } from '../utils/errorLog';
import { formatNumber, t, useLang } from '../utils/i18n';
import { formatCodeCountRu } from '../utils/units';
import { useTimedConfirm } from '../hooks/useTimedConfirm';
import { NumericInput } from './NumericInput';
import { VehicleBusInspector } from './VehicleBusInspector';
import { VehicleHealthCard } from './VehicleHealthCard';
import { useVehicleBusSnapshot } from '../contexts/VehicleBusContext';
import { computeVehicleHealth } from '../utils/vehicleHealth';

export type ObdConsoleTab = 'live' | 'bus' | 'dtc' | 'custom' | 'log';

interface ObdTelemetryConsoleProps {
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
  onClose?: () => void;
  compactHeader?: boolean;
}

const PID_TO_THRESHOLD_KEY: Partial<Record<string, ObdThresholdKey>> = {
  tmp: 'coolant',
  volt: 'voltage',
  rpm: 'rpm',
  load: 'load',
  iat: 'iat',
  fuel: 'fuel',
  stft: 'stft',
  ltft: 'ltft',
  oil: 'oil',
};

const SparklineSvg: React.FC<{
  data: number[];
  max: number;
  signed?: boolean;
  alertLevel?: 'ok' | 'warn' | 'bad';
  height?: number;
}> = ({ data, max, signed = false, alertLevel = 'ok', height = 34 }) => {
  const width = 160;
  const pts = data.slice(-48);
  const strokeColor =
    alertLevel === 'bad'
      ? '#ef4444'
      : alertLevel === 'warn'
        ? '#f59e0b'
        : 'var(--accent-color)';

  if (pts.length < 2) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible opacity-35"
        style={{ height }}
        aria-hidden="true"
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="currentColor"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  let lo = signed ? -max : 0;
  let hi = max;
  const dMin = Math.min(...pts);
  const dMax = Math.max(...pts);
  if (dMin < lo) lo = dMin;
  if (dMax > hi) hi = dMax;
  if (hi - lo < 0.001) {
    hi = lo + 1;
  }

  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * width;
    const norm = (v - lo) / (hi - lo);
    const y = height - 3 - norm * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const areaPoints = `0,${height} ${coords.join(' ')} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      aria-hidden="true"
    >
      <polygon points={areaPoints} fill={strokeColor} fillOpacity={0.1} />
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
};

export const ObdTelemetryConsole: React.FC<ObdTelemetryConsoleProps> = ({
  canStatus,
  obdState,
  customPids,
  tempUnit,
  thresholds,
  obdAlertsEnabled,
  initialTab,
  demoScenario = 'normal',
  onChangeDemoScenario,
  onStartDemo,
  onToggleDemo,
  onConnectSerialObd,
  onConnectBleObd,
  onConnectWifiObd,
  onDisconnectCan,
  onReadDtc,
  onClearDtc,
  onReadFreezeFrame,
  onSendRawCommand,
  onClearLog,
  onToggleShowPoll,
  onUpdateCustomPids,
  onClose,
}) => {
  useLang();
  const [tab, setTab] = useState<ObdConsoleTab>(initialTab ?? 'live');
  const [confirmClearDtc, setConfirmClearDtc] = useTimedConfirm<boolean>();
  const [confirmClearLog, setConfirmClearLog] = useTimedConfirm<boolean>();
  const [confirmDeletePidId, setConfirmDeletePidId] = useTimedConfirm<string>();
  const [rawInput, setRawInput] = useState('');
  const [manualDtcQuery, setManualDtcQuery] = useState('P0300');
  const [copiedReport, setCopiedReport] = useState(false);
  const tabBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (tabBodyRef.current) {
      tabBodyRef.current.scrollTop = 0;
    }
  }, [tab]);

  // Custom PID creation form state
  const [pidName, setPidName] = useState('');
  const [pidHeader, setPidHeader] = useState('');
  const [pidCmd, setPidCmd] = useState('');
  const [pidFormula, setPidFormula] = useState('A');
  const [pidUnit, setPidUnit] = useState('');
  const [pidDec, setPidDec] = useState(0);
  const [pidMax, setPidMax] = useState(100);
  const [pidFormError, setPidFormError] = useState<string | null>(null);

  const isDemo = obdState.demo || canStatus.source === 'demo-emu';
  const isConnected = canStatus.connected || isDemo;
  const activeDtcCodes = useMemo(() => {
    if (obdState.dtc) {
      return Array.from(new Set([...obdState.dtc.st, ...obdState.dtc.pe, ...obdState.dtc.pm]));
    }
    return canStatus.dtcCodes;
  }, [canStatus.dtcCodes, obdState.dtc]);

  const totalDtcCount = useMemo(() => {
    if (obdState.dtc) {
      return obdState.dtc.st.length + obdState.dtc.pe.length + obdState.dtc.pm.length;
    }
    return canStatus.dtcCount ?? canStatus.dtcCodes.length;
  }, [canStatus.dtcCodes.length, canStatus.dtcCount, obdState.dtc]);

  const dtcIncomplete = isDtcReadIncomplete(obdState.dtc);
  const dtcCountLabel = dtcIncomplete && totalDtcCount === 0 ? '—' : totalDtcCount;
  const busSnapshot = useVehicleBusSnapshot();

  const healthReport = useMemo(
    () =>
      computeVehicleHealth({
        busSnapshot,
        obdState,
        thresholds,
        alertsEnabled: obdAlertsEnabled,
        tempUnit,
      }),
    [busSnapshot, obdState, thresholds, obdAlertsEnabled, tempUnit],
  );

  const driftReport = useMemo(
    () =>
      analyzeTelemetryDrift({
        values: obdState.values,
        history: obdState.history,
        driftHistory: obdState.driftHistory,
        thresholds,
        alertsEnabled: obdAlertsEnabled,
        tempUnit,
      }),
    [obdAlertsEnabled, obdState.driftHistory, obdState.history, obdState.values, tempUnit, thresholds],
  );

  const dtcBundle = useMemo(
    () => analyzeDtcSet(activeDtcCodes, obdState.values),
    [activeDtcCodes, obdState.values],
  );

  const manualDtcNormalized = manualDtcQuery.trim().toUpperCase();
  const manualDtcGuide = useMemo<DtcDetailedGuide | null>(() => {
    if (!/^[PCBU][0-9A-F]{4}$/.test(manualDtcNormalized)) return null;
    return getDtcDetailedGuide(manualDtcNormalized);
  }, [manualDtcNormalized]);

  const visibleLog = useMemo(() => {
    const filtered = obdState.showPoll
      ? obdState.log
      : obdState.log.filter((entry) => entry.src !== 'poll');
    return filtered.slice(-120);
  }, [obdState.log, obdState.showPoll]);

  const formatPidVal = (key: string, val: number | null | undefined): string => {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const def = OBD_PID_BY_KEY[key];
    if (!def) return String(val);
    const display = def.isTemp ? convTemp(val, tempUnit) : val;
    return display.toFixed(def.dec);
  };

  const getPidUnit = (key: string): string => {
    const def = OBD_PID_BY_KEY[key];
    if (!def) return '';
    return def.isTemp ? tempUnitLabel(tempUnit) : def.u ? t(def.u) : '';
  };

  const getPidAlertLevel = (key: string, val: number | null | undefined): 'ok' | 'warn' | 'bad' => {
    if (key === 'oilp') {
      const rpm = obdState.values.rpm;
      if (obdAlertsEnabled && typeof val === 'number' && typeof rpm === 'number' && rpm > 1200 && val < 1.15) {
        return 'bad';
      }
      return 'ok';
    }
    const tKey = PID_TO_THRESHOLD_KEY[key];
    if (!tKey) return 'ok';
    return evaluateObdMetricLevel(tKey, val, thresholds, obdAlertsEnabled);
  };

  const handleDownloadReport = () => {
    const txt = exportObdReport(canStatus.adapterName, obdState, tempUnit);
    exportDiagnosticReportFile(txt, `moondrive-obd-${new Date().toISOString().slice(0, 10)}.txt`);
  };

  const handleCopyLog = async () => {
    const lines = visibleLog.map((x) => {
      const d = new Date(x.t);
      const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      return `${t} [${x.kind.toUpperCase()}] ${x.msg}`;
    });
    const res = await copyDiagnosticText(lines.join('\n') || t('Журнал пуст'));
    if (res.ok) {
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 1800);
    }
  };

  const handleSendRaw = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = rawInput.trim();
    if (!cmd) return;
    setRawInput('');
    await onSendRawCommand(cmd);
  };

  const handleAddCustomPid = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCmd = pidCmd.replace(/\s+/g, '').toUpperCase();
    if (!pidName.trim()) {
      setPidFormError(t('Укажите название датчика'));
      return;
    }
    if (!/^[0-9A-F]{4,8}$/.test(cleanCmd)) {
      setPidFormError(t('Команда должна содержать 4–8 HEX символов (например 221470)'));
      return;
    }
    const testVal = evalPidFormula(pidFormula, [10, 20, 30, 40]);
    if (testVal === null) {
      setPidFormError(t('Некорректная формула (допустимы A, B, C, D и +, -, *, /, скобки)'));
      return;
    }
    setPidFormError(null);
    const newPid: CustomPidDef = {
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: pidName.trim(),
      header: pidHeader.replace(/\s+/g, '').toUpperCase(),
      cmd: cleanCmd,
      formula: pidFormula.trim() || 'A',
      unit: pidUnit.trim(),
      decimals: pidDec,
      max: Math.max(1, pidMax),
      enabled: true,
    };
    onUpdateCustomPids((prev) => [...prev, newPid]);
    setPidName('');
    setPidHeader('');
    setPidCmd('');
    setPidFormula('A');
    setPidUnit('');
  };

  const handleAddPresetPid = (preset: (typeof DEFAULT_CUSTOM_PID_PRESETS)[number]) => {
    const exists = customPids.some((p) => p.cmd === preset.cmd && p.name === preset.name);
    if (exists) return;
    onUpdateCustomPids((prev) => [
      ...prev,
      {
        id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: preset.name,
        header: preset.header,
        cmd: preset.cmd,
        formula: preset.formula,
        unit: preset.unit,
        decimals: preset.decimals,
        max: preset.max,
        enabled: true,
      },
    ]);
  };

  const renderDtcGuideCard = (guide: DtcDetailedGuide, keyPrefix: string) => {
    const cardTone =
      guide.driveVerdict === 'stop' || guide.urgencyLevel >= 3
        ? 'border-red-500/40 bg-red-500/5'
        : guide.driveVerdict === 'caution' || guide.urgencyLevel === 2
          ? 'border-amber-500/40 bg-amber-500/5'
          : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]';
    const verdictColor =
      guide.driveVerdict === 'stop'
        ? 'text-red-600 dark:text-red-400'
        : guide.driveVerdict === 'caution'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-600 dark:text-emerald-400';
    const urgColor =
      guide.urgencyLevel >= 3
        ? 'text-red-600 dark:text-red-400'
        : guide.urgencyLevel === 2
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-zinc-600 dark:text-zinc-400';

    return (
      <div key={`${keyPrefix}-${guide.code}`} className={`p-4 rounded-2xl border ${cardTone} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {guide.code}
            </span>
            <span className="text-zinc-400 dark:text-zinc-500">·</span>
            <span className="text-zinc-600 dark:text-zinc-300 font-medium">{guide.subsystem}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className={`font-semibold inline-flex items-center gap-1 ${urgColor}`}>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {guide.urgencyLabel}
            </span>
            <span className="text-zinc-400 dark:text-zinc-500">·</span>
            <span className={`font-semibold inline-flex items-center gap-1 ${verdictColor}`}>
              {guide.driveVerdict === 'stop' ? (
                <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
              ) : guide.driveVerdict === 'can_drive' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              {guide.driveVerdictLabel}
            </span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
            {guide.title}
          </div>
          <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
            {guide.plainExplanation}
          </p>
        </div>

        <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-2 text-xs">
          <div>
            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
              {t('Можно ли ехать:')}{' '}
            </span>
            <span className="text-zinc-600 dark:text-zinc-300">{guide.drivingAdvice}</span>
          </div>

          {guide.whatToCheck.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold text-zinc-800 dark:text-zinc-200">
                {t('Что проверить:')}
              </div>
              <ol className="space-y-1 text-zinc-600 dark:text-zinc-300">
                {guide.whatToCheck.map((step, idx) => (
                  <li key={`${keyPrefix}-${guide.code}-s-${idx}`} className="flex items-start gap-2">
                    <span className="font-mono-tabular text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5">
                      {idx + 1}.
                    </span>
                    <span className="leading-snug">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderDtcGroup = (title: string, modeHint: string, codes: string[]) => {
    if (!codes.length) return null;
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
          <span className="font-mono-tabular">
            {modeHint} · {codes.length}
          </span>
        </div>
        <div className="space-y-3">
          {codes.map((code) => renderDtcGuideCard(getDtcDetailedGuide(code), title))}
        </div>
      </div>
    );
  };

  return (
    <div className="vision-vehicle-console flex flex-col h-full min-h-0 gap-2.5 sm:gap-3">
      {/* Header Control Bar */}
      <div className="shrink-0 flex flex-wrap min-[600px]:flex-nowrap items-center justify-between gap-2 sm:gap-3 pb-2.5 border-b border-zinc-200 dark:border-zinc-700">
        <div className="flex-1 min-w-0 flex items-center gap-3.5">
          <GaugeSolid className="w-5 h-5 text-[var(--accent-color)] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-sm sm:text-base font-display font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {t('Диагностика OBD-II и телеметрия')}
            </div>
            <div className="text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
              {isConnected
                ? [
                    canStatus.adapterName ?? (isDemo ? t('Демо ELM327 v1.5 (CAN)') : 'ELM327'),
                    canStatus.protocol ?? (isDemo ? 'ISO 15765-4 (CAN 11/500)' : 'CAN'),
                    obdState.vin ? `VIN ${obdState.vin}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : t('Адаптер не подключён · Выберите USB, BLE или Демо')}
            </div>
          </div>
        </div>

        <div className="shrink-0 flex flex-wrap min-[600px]:flex-nowrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleDemo}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 car-transition cursor-pointer ${
              isDemo
                ? 'text-white'
                : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
            }`}
            style={
              isDemo
                ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                : undefined
            }
          >
            {isDemo ? <Square className="w-3.5 h-3.5 shrink-0" fill="currentColor" /> : <Play className="w-3.5 h-3.5 shrink-0" fill="currentColor" />}
            {isDemo ? t('Остановить демо') : t('Демо OBD-II')}
          </button>

          {!isDemo && (
            <>
              <button
                type="button"
                onClick={onConnectSerialObd}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Usb className="w-3.5 h-3.5 shrink-0" />
                USB
              </button>
              <button
                type="button"
                onClick={onConnectBleObd}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BluetoothSolid className="w-3.5 h-3.5 shrink-0" />
                BLE
              </button>
              {onConnectWifiObd && (
                <button
                  type="button"
                  onClick={onConnectWifiObd}
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <WifiSolid className="w-3.5 h-3.5 shrink-0" />
                  Wi-Fi
                </button>
              )}
            </>
          )}

          {isConnected && (
            <>
              <button
                type="button"
                onClick={() => {
                  onReadDtc();
                  setTab('dtc');
                }}
                disabled={obdState.dtcBusy}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${obdState.dtcBusy ? 'animate-spin' : ''}`} />
                DTC ({dtcCountLabel})
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                {t('Отчёт')}
              </button>
              {!isDemo && (
                <button
                  type="button"
                  onClick={onDisconnectCan}
                  className="min-h-[44px] px-3 rounded-xl bg-zinc-100 dark:bg-[#333742] text-xs font-medium text-[var(--accent-color)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('Откл.')}
                </button>
              )}
            </>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрыть диагностику')}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-100 dark:bg-[#333742] flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {canStatus.error && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 shrink-0">
          {canStatus.error}
        </div>
      )}

      {/* Split Layout: Left Navigation Column + Full-Height Content */}
      <div className="flex-1 min-h-0 flex flex-col min-[480px]:grid min-[480px]:grid-cols-[172px_1fr] sm:grid-cols-[196px_1fr] lg:grid-cols-[216px_1fr] gap-2.5 sm:gap-3.5">
        {/* Left Navigation Column */}
        <aside className="flex flex-row min-[480px]:flex-col gap-1 p-1.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 overflow-x-auto min-[480px]:overflow-x-hidden min-[480px]:overflow-y-auto car-scroll shrink-0">
          {(
            [
              { id: 'live', label: t('Датчики'), icon: <GaugeSolid className="w-4 h-4 shrink-0" /> },
              { id: 'bus', label: t('Шина данных'), icon: <CpuSolid className="w-4 h-4 shrink-0" /> },
              {
                id: 'dtc',
                label: isConnected ? t('Ошибки DTC ({})', dtcCountLabel) : t('Ошибки DTC'),
                icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
              },
              {
                id: 'custom',
                label: t('Свои PID ({})', customPids.length),
                icon: <WrenchSolid className="w-4 h-4 shrink-0" />,
              },
              {
                id: 'log',
                label: t('Журнал и отчёт'),
                icon: <Terminal className="w-4 h-4 shrink-0" />,
              },
            ] as Array<{ id: ObdConsoleTab; label: string; icon: React.ReactNode }>
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-start gap-2 car-transition cursor-pointer whitespace-nowrap shrink-0 min-[480px]:w-full ${
                  active
                    ? 'bg-white dark:bg-[#2A2D36] text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Tab Body */}
        <div
          ref={tabBodyRef}
          className="flex-1 min-w-0 min-h-0 overflow-y-auto car-scroll space-y-4 pr-0.5"
        >
        {tab === 'live' && (
          <div className="space-y-4">
            {!isConnected && (
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <FlaskConical className="w-4 h-4 text-[var(--accent-color)]" />
                    {t('Нет активного подключения к автомобилю')}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('Запустите встроенный эмулятор ELM327 CAN для проверки всех 24 датчиков, графиков, ошибок DTC и стоп-кадра без физического адаптера.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                >
                  <Play className="w-4 h-4" fill="currentColor" />
                  {t('Запустить Демо OBD-II')}
                </button>
              </div>
            )}

            <VehicleHealthCard
              report={healthReport}
              onOpenDtcTab={() => setTab('dtc')}
            />

            {/* Quick Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
              <div className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                <div className="text-zinc-500 dark:text-zinc-400">Check Engine (MIL)</div>
                <div
                  className={`text-sm font-bold leading-snug mt-1 ${
                    obdState.mil?.on
                      ? 'text-amber-600 dark:text-amber-400'
                      : obdState.mil
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {obdState.mil
                    ? obdState.mil.on
                      ? t('Горит · {}', formatCodeCountRu(obdState.mil.n))
                      : t('Норма ({})', formatCodeCountRu(0))
                    : '—'}
                </div>
              </div>
              <div className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                <div className="text-zinc-500 dark:text-zinc-400">{t('Пробег (ЭБУ)')}</div>
                <div className="text-sm font-bold leading-snug mt-1 text-zinc-900 dark:text-zinc-100">
                  {obdState.values.odo != null
                    ? t('{} км', formatNumber(Math.round(obdState.values.odo)))
                    : '—'}
                </div>
              </div>
              <div className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                <div className="text-zinc-500 dark:text-zinc-400">{t('Мгновенный расход')}</div>
                <div className="text-sm font-bold leading-snug mt-1 text-zinc-900 dark:text-zinc-100">
                  {obdState.values.cons != null ? t('{} л/100км', obdState.values.cons.toFixed(1)) : '—'}
                </div>
              </div>
              <div className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700">
                <div className="text-zinc-500 dark:text-zinc-400">{t('Давление масла')}</div>
                <div className="text-sm font-bold leading-snug mt-1 text-zinc-900 dark:text-zinc-100">
                  {obdState.values.oilp != null ? t('{} бар', obdState.values.oilp.toFixed(2)) : '—'}
                </div>
              </div>
            </div>

            {/* Early Parameter Drift Monitoring (Pre-Check Engine) */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('Ранний контроль дрейфа (до Check Engine)')}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-snug">
                    {t('Отслеживает скрытую просадку бортсети и рост температуры после прогрева ещё до пороговых тревог.')}
                  </p>
                </div>

                {isDemo && onChangeDemoScenario && (
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700">
                    {(
                      [
                        { id: 'normal', label: t('Норма') },
                        { id: 'voltage-drop', label: t('Просадка АКБ') },
                        { id: 'coolant-rise', label: t('Рост ОЖ') },
                      ] as Array<{ id: ObdDemoScenario; label: string }>
                    ).map((item) => {
                      const active = demoScenario === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onChangeDemoScenario(item.id)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold car-transition cursor-pointer ${
                            active
                              ? 'text-white'
                              : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                          style={
                            active
                              ? { backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }
                              : undefined
                          }
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {driftReport.activeFindings.length > 0 && (
                <div className="space-y-2.5">
                  {driftReport.activeFindings.map((finding) => (
                    <div
                      key={finding.id}
                      className={`p-3.5 rounded-xl border space-y-1.5 ${
                        finding.severity === 'crit'
                          ? 'border-red-500/40 bg-red-500/8'
                          : 'border-amber-500/40 bg-amber-500/8'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                            finding.severity === 'crit'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {finding.title}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-zinc-600 dark:text-zinc-300">
                          {[finding.deltaText, finding.slopeText].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-snug">
                        {finding.detail}
                      </p>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          {t('Что проверить:')}{' '}
                        </span>
                        {finding.actionHint}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {driftReport.channels.map((ch) => {
                  const statusTone =
                    ch.status === 'crit' || ch.status === 'threshold'
                      ? 'text-red-600 dark:text-red-400'
                      : ch.status === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400';
                  const cellBorder =
                    ch.status === 'crit' || ch.status === 'threshold'
                      ? 'border-red-500/40'
                      : ch.status === 'warn'
                        ? 'border-amber-500/40'
                        : 'border-zinc-200 dark:border-zinc-700';

                  return (
                    <div
                      key={ch.channel}
                      title={ch.detail}
                      className={`px-3.5 py-3 rounded-xl bg-white dark:bg-[#2A2D36] border ${cellBorder} flex flex-col justify-between gap-1.5`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="truncate">{ch.label}</span>
                        {ch.direction === 'rising' ? (
                          <TrendingUp className={`w-3.5 h-3.5 shrink-0 ${statusTone}`} />
                        ) : ch.direction === 'falling' ? (
                          <TrendingDown className={`w-3.5 h-3.5 shrink-0 ${statusTone}`} />
                        ) : (
                          <Minus className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-1 font-mono-tabular">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {ch.currentFormatted}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {ch.deltaFormatted}
                        </span>
                      </div>
                      <div className={`text-[11px] font-semibold ${ch.available ? statusTone : 'text-zinc-400'}`}>
                        {ch.statusText}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4 Hero Telemetry Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {HERO_OBD_PIDS.map((k) => {
                const def = OBD_PID_BY_KEY[k];
                const rawVal = obdState.values[k];
                const lvl = getPidAlertLevel(k, rawVal);
                const hist = (obdState.history[k] ?? []).map((val) =>
                  def.isTemp ? convTemp(val, tempUnit) : val,
                );
                const mm = obdState.minMax[k];
                const mmMin = mm ? (def.isTemp ? convTemp(mm.min, tempUnit) : mm.min) : null;
                const mmMax = mm ? (def.isTemp ? convTemp(mm.max, tempUnit) : mm.max) : null;

                return (
                  <div
                    key={k}
                    className={`p-4 rounded-2xl border flex flex-col justify-between gap-2.5 ${
                      lvl === 'bad'
                        ? 'border-red-500/45 bg-red-500/5'
                        : lvl === 'warn'
                          ? 'border-amber-500/45 bg-amber-500/5'
                          : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 leading-snug">
                        {t(def.n)}
                      </span>
                      {lvl !== 'ok' && (
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            lvl === 'bad'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {lvl === 'bad' ? t('Критично') : t('Внимание')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1.5 font-mono-tabular">
                      <span className="text-3xl font-bold leading-none text-zinc-900 dark:text-zinc-100">
                        {formatPidVal(k, rawVal)}
                      </span>
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {getPidUnit(k)}
                      </span>
                    </div>
                    <SparklineSvg
                      data={hist}
                      max={def.isTemp ? convTemp(def.max, tempUnit) : def.max}
                      signed={def.sg}
                      alertLevel={lvl}
                      height={36}
                    />
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                      <span>{t('мин')} {mmMin !== null ? mmMin.toFixed(def.dec) : '—'}</span>
                      <span>{t('макс')} {mmMax !== null ? mmMax.toFixed(def.dec) : '—'}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Custom PIDs */}
            {customPids.some((p) => p.enabled) && (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Активные пользовательские PID')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {customPids
                    .filter((p) => p.enabled)
                    .map((cp) => {
                      const val = obdState.values[`custom:${cp.id}`];
                      const hist = obdState.history[`custom:${cp.id}`] ?? [];
                      const isPreset = DEFAULT_CUSTOM_PID_PRESETS.some(
                        (pr) => pr.name === cp.name,
                      );
                      const displayName = isPreset ? t(cp.name) : cp.name;
                      const displayUnit = isPreset && cp.unit ? t(cp.unit) : cp.unit;
                      return (
                        <div
                          key={cp.id}
                          className="px-3.5 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate">
                              {displayName}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">{cp.cmd}</span>
                          </div>
                          <div className="flex items-baseline gap-1 font-mono-tabular">
                            <span className="text-lg font-bold leading-none text-zinc-900 dark:text-zinc-100">
                              {val != null && Number.isFinite(val) ? val.toFixed(cp.decimals) : '—'}
                            </span>
                            <span className="text-xs text-zinc-500 dark:text-zinc-400">{displayUnit}</span>
                          </div>
                          <SparklineSvg data={hist} max={cp.max} height={26} />
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Extended Sensor Grid */}
            <div className="space-y-3">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Все параметры ЭБУ (PID Mode 01)')}<FeatureHelp topic="pid" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {OBD_PIDS.filter((p) => !HERO_OBD_PIDS.includes(p.k) && (!(p.calc || p.k==='fuelRate') || p.k==='cons' || obdState.values[p.k]!=null)).map((def) => {
                  const rawVal = obdState.values[def.k];
                  const lvl = getPidAlertLevel(def.k, rawVal);
                  const hist = (obdState.history[def.k] ?? []).map((val) =>
                    def.isTemp ? convTemp(val, tempUnit) : val,
                  );
                  const mm = obdState.minMax[def.k];
                  const mmMin = mm ? (def.isTemp ? convTemp(mm.min, tempUnit) : mm.min) : null;
                  const mmMax = mm ? (def.isTemp ? convTemp(mm.max, tempUnit) : mm.max) : null;

                  return (
                    <div
                      key={def.k}
                      className={`px-3.5 py-3 rounded-xl border flex flex-col justify-between gap-2 ${
                        lvl === 'bad'
                          ? 'border-red-500/45 bg-red-500/5'
                          : lvl === 'warn'
                            ? 'border-amber-500/45 bg-amber-500/5'
                            : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 leading-tight">
                          {t(def.n)}
                        </span>
                        {lvl !== 'ok' && (
                          <span
                            className={`text-[10px] font-semibold shrink-0 ${
                              lvl === 'bad'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {lvl === 'bad' ? t('Крит') : t('Порог')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 font-mono-tabular">
                        <span className="text-lg font-bold leading-none text-zinc-900 dark:text-zinc-100">
                          {formatPidVal(def.k, rawVal)}
                        </span>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {getPidUnit(def.k)}
                        </span>
                      </div>
                      <SparklineSvg
                        data={hist}
                        max={def.isTemp ? convTemp(def.max, tempUnit) : def.max}
                        signed={def.sg}
                        alertLevel={lvl}
                        height={26}
                      />
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
                        <span>{t('мин')} {mmMin !== null ? mmMin.toFixed(def.dec) : '—'}</span>
                        <span>{t('макс')} {mmMax !== null ? mmMax.toFixed(def.dec) : '—'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'dtc' && (
          <div className="space-y-4">
            {!isConnected ? (
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Подключите ELM327 или включите Демо OBD-II, чтобы прочитать коды неисправностей (Mode 03 / 07 / 0A) и стоп-кадр.')}
                </p>
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-contrast)' }}
                >
                  <Play className="w-4 h-4" fill="currentColor" />
                  {t('Запустить Демо OBD-II')}
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 max-w-full">
                    <button
                      type="button"
                      onClick={onReadDtc}
                      disabled={obdState.dtcBusy}
                      className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${obdState.dtcBusy ? 'animate-spin' : ''}`} />
                      {t('Прочитать коды (03 / 07 / 0A)')}
                    </button>
                    <FeatureHelp topic="dtc" />
                    </div>
                    <div className="flex items-center gap-1 max-w-full">
                    <button
                      type="button"
                      onClick={onReadFreezeFrame}
                      disabled={obdState.ffBusy}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${obdState.ffBusy ? 'animate-spin' : ''}`} />
                      {t('Стоп-кадр (Mode 02)')}
                    </button>
                    <FeatureHelp topic="freeze" />
                    </div>
                  </div>

                  {!confirmClearDtc ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearDtc(true)}
                      disabled={obdState.dtcBusy || totalDtcCount === 0}
                      className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('Сбросить ошибки (Mode 04)')}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearDtc(null);
                          onClearDtc();
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('Подтвердить сброс')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearDtc(null)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                      >
                        {t('Отмена')}
                      </button>
                    </div>
                  )}
                </div>

                {/* DTC Results */}
                {obdState.dtc && !dtcIncomplete && !obdState.mil?.on && totalDtcCount === 0 && (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-3 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <div>
                      <div className="font-semibold text-sm">{t('Ошибок ЭБУ не обнаружено')}</div>
                      <div>{t('Лампа Check Engine (MIL) не активна, коды неисправностей отсутствуют.')}</div>
                    </div>
                  </div>
                )}

                {/* Combined Drive Verdict & Correlated Root Cause */}
                {dtcBundle.codes.length > 0 && (
                  <div
                    className={`p-4 rounded-2xl border space-y-2.5 ${
                      dtcBundle.driveVerdict === 'stop'
                        ? 'border-red-500/40 bg-red-500/8'
                        : dtcBundle.driveVerdict === 'caution'
                          ? 'border-amber-500/40 bg-amber-500/8'
                          : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#333742]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        className={`text-sm font-bold inline-flex items-center gap-2 ${
                          dtcBundle.driveVerdict === 'stop'
                            ? 'text-red-600 dark:text-red-400'
                            : dtcBundle.driveVerdict === 'caution'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {dtcBundle.driveVerdict === 'stop' ? (
                          <OctagonAlert className="w-4 h-4 shrink-0" />
                        ) : dtcBundle.driveVerdict === 'can_drive' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        {dtcBundle.driveVerdictLabel}
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                        {dtcBundle.codes.join(', ')}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {dtcBundle.headline}
                    </div>
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {dtcBundle.summary}
                    </p>

                    {dtcBundle.correlatedFindings.length > 0 && (
                      <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-1.5 text-xs">
                        {dtcBundle.correlatedFindings.map((corr) => (
                          <div key={corr.id} className="space-y-0.5">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {t('С чего начать ({}):', corr.codes.join(' + '))}{' '}
                              <span className="font-normal text-zinc-700 dark:text-zinc-300">
                                {corr.priorityCheck}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {dtcBundle.liveCorroboration && (
                      <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200 pt-1">
                        {dtcBundle.liveCorroboration}
                      </div>
                    )}
                  </div>
                )}

                {obdState.dtc && (
                  <div className="space-y-4">
                    {dtcIncomplete && <div className="text-xs text-zinc-500 dark:text-zinc-400">{t('Коды не прочитаны')}</div>}
                    {renderDtcGroup(t('Подтверждённые ошибки'), 'Mode 03', obdState.dtc.st)}
                    {renderDtcGroup(t('Ожидающие (Pending)'), 'Mode 07', obdState.dtc.pe)}
                    {renderDtcGroup(t('Постоянные (Permanent)'), 'Mode 0A', obdState.dtc.pm)}
                  </div>
                )}

                {!obdState.dtc && canStatus.dtcCodes.length > 0 && (
                  <div className="space-y-4">
                    {renderDtcGroup(t('Активные коды ЭБУ'), 'OBD-II', canStatus.dtcCodes)}
                  </div>
                )}

                {/* Freeze Frame */}
                {obdState.ff && !obdState.ff.none && obdState.ff.vals && obdState.ff.vals.length > 0 && (
                  <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {t('Стоп-кадр условий неисправности (Mode 02)')}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-[var(--accent-color)]">
                        {t('Код: {}', obdState.ff.code ?? '')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono-tabular">
                      {obdState.ff.vals.map(([label, val]) => (
                        <div
                          key={label}
                          className="px-3.5 py-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700"
                        >
                          <div className="text-zinc-500 dark:text-zinc-400">{label}</div>
                          <div className="text-sm font-bold leading-snug text-zinc-900 dark:text-zinc-100 mt-1">
                            {val}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Readiness Monitors */}
                {obdState.readiness && obdState.readiness.items.length > 0 && (
                  <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {t('Мониторы готовности систем (Mode 01 · PID 01)')}<FeatureHelp topic="ready" />
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {obdState.readiness.diesel ? t('Дизель') : t('Бензин / Искровое зажигание')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      {obdState.readiness.items.map((item) => (
                        <div
                          key={item.name}
                          className="px-3.5 py-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2"
                        >
                          <span className="text-zinc-700 dark:text-zinc-300 truncate">{item.name}</span>
                          <span
                            className={`font-semibold shrink-0 ${
                              item.ready
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {item.ready ? t('Готов') : t('Не завершён')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Offline Smart DTC Lookup */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('Справочник и расшифровка кода DTC (офлайн)')}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-snug">
                  {t('Введите любой код OBD-II, чтобы узнать срочность, можно ли ехать и с чего начать проверку.')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manualDtcQuery}
                    onChange={(e) => setManualDtcQuery(e.target.value.toUpperCase())}
                    maxLength={6}
                    placeholder={t('Код ошибки (напр. P0300, P0171)')}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold uppercase focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['P0300', 'P0171', 'P0420', 'P0562', 'P0217', 'U0100'].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setManualDtcQuery(sample)}
                      className={`min-h-[40px] px-3 rounded-xl border font-mono-tabular text-xs font-semibold cursor-pointer car-transition ${
                        manualDtcNormalized === sample
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-white dark:bg-[#2A2D36] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                      }`}
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              {manualDtcGuide ? (
                renderDtcGuideCard(manualDtcGuide, 'lookup')
              ) : manualDtcNormalized.length > 0 ? (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Укажите 5-символьный код формата P0300, C0035, B0001 или U0100.')}
                </div>
              ) : null}
            </div>
          </div>
        )}

        {tab === 'custom' && (
          <div className="space-y-4">
            {/* Presets */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Быстрое добавление расширенных PID (UDS / Mode 21–22)')}
              </div>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_CUSTOM_PID_PRESETS.map((preset) => {
                  const alreadyAdded = customPids.some(
                    (p) => p.cmd === preset.cmd && p.name === preset.name,
                  );
                  return (
                    <button
                      key={preset.cmd + preset.name}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddPresetPid(preset)}
                      className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                    >
                      <Plus className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                      <span>{t(preset.name)}</span>
                      <span className="font-mono-tabular text-zinc-400">{preset.cmd}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Add Custom PID Form */}
            <form
              onSubmit={handleAddCustomPid}
              className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 space-y-3"
            >
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('Добавить свой параметр (PID + формула)')}<FeatureHelp topic="custom" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input
                  type="text"
                  value={pidName}
                  onChange={(e) => setPidName(e.target.value)}
                  placeholder={t('Название (напр. Темп. АКПП)')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                />
                <input
                  type="text"
                  value={pidHeader}
                  onChange={(e) => setPidHeader(e.target.value)}
                  placeholder={t('CAN Header (напр. 7E1, опц.)')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                />
                <input
                  type="text"
                  value={pidCmd}
                  onChange={(e) => setPidCmd(e.target.value)}
                  placeholder={t('HEX команда (напр. 221E1C)')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <input
                  type="text"
                  value={pidFormula}
                  onChange={(e) => setPidFormula(e.target.value)}
                  placeholder={t('Формула: (A*256+B)*0.01')}
                  className="col-span-2 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                />
                <input
                  type="text"
                  value={pidUnit}
                  onChange={(e) => setPidUnit(e.target.value)}
                  placeholder={t('Ед. (°C, бар)')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                />
                <div className="flex gap-2">
                  <NumericInput
                    min={0}
                    max={3}
                    fallback={0}
                    integer
                    value={pidDec}
                    onChange={setPidDec}
                    title={t('Знаков после запятой')}
                    className="w-16 min-h-[44px] px-2 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                  />
                  <NumericInput
                    min={1}
                    max={1_000_000}
                    fallback={100}
                    value={pidMax}
                    onChange={setPidMax}
                    title={t('Максимум шкалы')}
                    className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 font-mono-tabular focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]"
                  />
                </div>
              </div>

              {pidFormError && <div className="text-xs text-red-500">{pidFormError}</div>}

              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {t('Добавить PID')}
              </button>
            </form>

            {/* Saved Custom PIDs */}
            {customPids.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-600 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400 text-center">
                {t('Пользовательских PID пока нет. Выберите готовый пресет выше или добавьте свой.')}
              </div>
            ) : (
              <div className="space-y-3">
                {customPids.map((cp) => {
                  const liveVal = obdState.values[`custom:${cp.id}`];
                  const isPreset = DEFAULT_CUSTOM_PID_PRESETS.some(
                    (pr) => pr.name === cp.name,
                  );
                  const displayName = isPreset ? t(cp.name) : cp.name;
                  const displayUnit = isPreset && cp.unit ? t(cp.unit) : cp.unit;
                  return (
                    <div
                      key={cp.id}
                      className="px-4 py-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <label className="flex items-center gap-3 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cp.enabled}
                          onChange={() =>
                            onUpdateCustomPids((prev) =>
                              prev.map((item) =>
                                item.id === cp.id ? { ...item, enabled: !item.enabled } : item,
                              ),
                            )
                          }
                          className="w-4 h-4 accent-[var(--accent-color)]"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {displayName}
                          </div>
                          <div className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                            {cp.header ? `ATSH ${cp.header} · ` : ''}
                            {cp.cmd} · {cp.formula}
                          </div>
                        </div>
                      </label>

                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {liveVal != null && Number.isFinite(liveVal)
                            ? `${liveVal.toFixed(cp.decimals)} ${displayUnit}`
                            : '—'}
                        </span>
                        {confirmDeletePidId === cp.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeletePidId(null);
                                onUpdateCustomPids((prev) => prev.filter((item) => item.id !== cp.id));
                              }}
                              className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t('Удалить')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePidId(null)}
                              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                            >
                              {t('Отмена')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePidId(cp.id)}
                            aria-label={t('Удалить {}', displayName)}
                            className="min-w-[40px] min-h-[40px] rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-500 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'log' && (
          <div className="space-y-4">
            {/* Counters & Controls */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono-tabular text-xs text-zinc-600 dark:text-zinc-400">
                TX: <strong className="text-zinc-900 dark:text-zinc-100">{obdState.counters.tx}</strong> · RX:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">{obdState.counters.rx}</strong> ·{' '}
                {t('Ошибки')}:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">{obdState.counters.timeouts}</strong>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer px-2 min-h-[40px]">
                  <input
                    type="checkbox"
                    checked={obdState.showPoll}
                    onChange={onToggleShowPoll}
                    className="w-4 h-4 accent-[var(--accent-color)]"
                  />
                  {t('Показывать фоновый опрос')}
                </label>

                <button
                  type="button"
                  onClick={handleCopyLog}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedReport ? t('Скопировано') : t('Копировать')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('Скачать .txt')}
                </button>
                {confirmClearLog ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearLog(null);
                        onClearLog();
                      }}
                      className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('Подтвердить')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearLog(null)}
                      className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium cursor-pointer"
                    >
                      {t('Отмена')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLog(true)}
                    disabled={visibleLog.length === 0}
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-red-600 dark:text-red-400 disabled:opacity-40 cursor-pointer"
                  >
                    {t('Очистить')}
                  </button>
                )}
              </div>
            </div>

            {/* Raw AT / Hex Command Bar */}
            <form onSubmit={handleSendRaw} className="flex items-center gap-2">
              <input
                type="text"
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder={t('AT / OBD команда (например: ATZ, ATRV, 0100, 03, 0902, 221470)')}
                disabled={!canStatus.connected || canStatus.source === 'can-ws'}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!canStatus.connected || canStatus.source === 'can-ws' || !rawInput.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                {t('Отправить')}
              </button>
            </form>

            {/* Quick AT/PID Buttons */}
            <div className="flex flex-wrap gap-2">
              {['ATZ', 'ATDP', 'ATRV', '0100', '0101', '03', '0902', '221470'].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={!canStatus.connected || canStatus.source === 'can-ws'}
                  onClick={() => void onSendRawCommand(cmd)}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-50 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 font-mono-tabular text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer disabled:opacity-40"
                >
                  {cmd}
                </button>
              ))}
            </div>

            {/* Log Terminal */}
            <div className="p-4 rounded-2xl bg-zinc-950 text-zinc-200 border border-zinc-800 font-mono-tabular text-xs leading-relaxed h-64 overflow-y-auto car-scroll space-y-1">
              {visibleLog.length === 0 ? (
                <div className="text-zinc-500">
                  {t('Журнал обмена ELM327 пуст. Запустите Демо OBD-II или отправьте команду.')}
                </div>
              ) : (
                visibleLog.map((entry, idx) => {
                  const d = new Date(entry.t);
                  const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
                  const kindCls =
                    entry.kind === 'tx'
                      ? 'text-sky-400'
                      : entry.kind === 'rx'
                        ? 'text-emerald-400'
                        : entry.kind === 'err'
                          ? 'text-red-400'
                          : 'text-amber-300';
                  return (
                    <div key={`${entry.t}-${idx}`} className="flex gap-2 break-all">
                      <span className="text-zinc-500 shrink-0">{ts}</span>
                      <span className={`${kindCls} font-semibold shrink-0 uppercase`}>
                        {entry.kind}
                      </span>
                      <span>{entry.msg}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
        {tab === 'bus' && <VehicleBusInspector />}
        </div>
      </div>
    </div>
  );
};
