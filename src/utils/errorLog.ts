import { useEffect, useState } from 'react';
import type {
  CanBusStatus,
  LauncherSettings,
  ObdAlertEvent,
  ObdDiagnosticsState,
} from '../types/launcher';
import type {
  AnrReportEntry,
  AnrTelemetrySnapshot,
  DeviceFeaturesSnapshot,
  LauncherStatusSnapshot,
  NativePermissionsSnapshot,
  SystemCapabilities,
  SystemEventLogEntry,
} from '../types/nativeBridge';
import { getAppLocale, getLang, t } from './i18n';
import { resolveCurrentAppVersion } from './githubUpdater';
import {
  awaitNativeOperation,
  getNativeBridge,
  parseBridgeOperationResult,
} from './nativeBridge';

export type AppErrorLevel = 'error' | 'warn' | 'info';
export type AppErrorSource =
  | 'js'
  | 'promise'
  | 'react'
  | 'console'
  | 'bridge'
  | 'storage'
  | 'obd'
  | 'network'
  | 'app';

export interface AppErrorLogEntry {
  id: string;
  timestamp: number;
  level: AppErrorLevel;
  source: AppErrorSource;
  code: string;
  message: string;
  location?: string;
  stack?: string;
  componentStack?: string;
  details?: Record<string, unknown>;
  count?: number;
}

const STORAGE_KEY = 'moondrive.runtimeErrorLog.v1';
const MAX_LOG_ENTRIES = 120;

let entriesCache: AppErrorLogEntry[] | null = null;
const listeners = new Set<(entries: AppErrorLogEntry[]) => void>();
let handlersInstalled = false;
let isRecordingInternal = false;
let seqCounter = 0;

function safeSlice(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.length > maxLen ? `${value.slice(0, maxLen)}…` : value;
}

function formatUnknownArg(arg: unknown): string {
  if (arg instanceof Error) {
    return `${arg.name}: ${arg.message}`;
  }
  if (typeof arg === 'string') return arg;
  if (typeof arg === 'number' || typeof arg === 'boolean' || arg === null || arg === undefined) {
    return String(arg);
  }
  try {
    return JSON.stringify(arg);
  } catch {
    return Object.prototype.toString.call(arg);
  }
}

function loadStoredEntries(): AppErrorLogEntry[] {
  if (entriesCache !== null) return entriesCache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      entriesCache = [];
      return entriesCache;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      entriesCache = [];
      return entriesCache;
    }
    entriesCache = parsed
      .filter(
        (item): item is AppErrorLogEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.timestamp === 'number' &&
          typeof item.message === 'string',
      )
      .slice(0, MAX_LOG_ENTRIES);
    return entriesCache;
  } catch {
    entriesCache = [];
    return entriesCache;
  }
}

function persistEntries(next: AppErrorLogEntry[]) {
  entriesCache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors inside WebView
  }
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Never propagate subscriber failures back into logger
    }
  }
}

export function safeLocalStorageSet(
  key: string,
  value: string,
  errorCode = 'STORAGE_WRITE_ERROR',
): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    recordAppError({
      level: 'warn',
      source: 'storage',
      code: errorCode,
      message: err instanceof Error ? err.message : t('Не удалось сохранить данные в localStorage'),
      location: key,
    });
    return false;
  }
}

export function getSystemEventTone(ev: Pick<SystemEventLogEntry, 'status' | 'level'>): 'ok' | 'warn' | 'err' {
  if (ev.status === 'success' && ev.level !== 'error' && ev.level !== 'warn') {
    return 'ok';
  }
  if (ev.status === 'unavailable' || ev.level === 'warn') {
    return 'warn';
  }
  return 'err';
}

export function isSystemEventIssue(ev: Pick<SystemEventLogEntry, 'status' | 'level'>): boolean {
  return getSystemEventTone(ev) !== 'ok';
}

export function getAppErrorLog(): AppErrorLogEntry[] {
  return loadStoredEntries();
}

export function subscribeAppErrorLog(listener: (entries: AppErrorLogEntry[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppErrorLog(): AppErrorLogEntry[] {
  const [entries, setEntries] = useState<AppErrorLogEntry[]>(() => getAppErrorLog());
  useEffect(() => {
    setEntries(getAppErrorLog());
    return subscribeAppErrorLog(setEntries);
  }, []);
  return entries;
}

export function recordAppError(input: {
  level?: AppErrorLevel;
  source: AppErrorSource;
  code: string;
  message: string;
  location?: string;
  stack?: string;
  componentStack?: string;
  details?: Record<string, unknown>;
}): void {
  if (isRecordingInternal) return;
  isRecordingInternal = true;
  try {
    const now = Date.now();
    const level: AppErrorLevel = input.level ?? 'error';
    const message = safeSlice(input.message.trim() || 'Unknown error', 600);
    const code = safeSlice(input.code.trim() || 'ERROR', 48);
    const stack = input.stack ? safeSlice(input.stack, 1600) : undefined;
    const componentStack = input.componentStack ? safeSlice(input.componentStack, 1600) : undefined;
    const location = input.location ? safeSlice(input.location, 180) : undefined;

    const current = loadStoredEntries();
    const head = current[0];
    // Coalesce identical bursts within 5 seconds
    if (
      head &&
      head.level === level &&
      head.source === input.source &&
      head.code === code &&
      head.message === message &&
      now - head.timestamp < 5000
    ) {
      const updatedHead: AppErrorLogEntry = {
        ...head,
        timestamp: now,
        count: (head.count ?? 1) + 1,
      };
      persistEntries([updatedHead, ...current.slice(1)]);
      return;
    }

    seqCounter += 1;
    const entry: AppErrorLogEntry = {
      id: `app-${now}-${seqCounter}`,
      timestamp: now,
      level,
      source: input.source,
      code,
      message,
      ...(location ? { location } : {}),
      ...(stack ? { stack } : {}),
      ...(componentStack ? { componentStack } : {}),
      ...(input.details ? { details: input.details } : {}),
    };
    persistEntries([entry, ...current].slice(0, MAX_LOG_ENTRIES));
  } finally {
    isRecordingInternal = false;
  }
}

export function clearAppErrorLog(): void {
  persistEntries([]);
}

export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;

  window.addEventListener(
    'error',
    (ev: Event) => {
      if (ev instanceof ErrorEvent) {
        const err = ev.error;
        const location =
          ev.filename && ev.lineno
            ? `${ev.filename.split('/').pop() || ev.filename}:${ev.lineno}:${ev.colno || 0}`
            : undefined;
        recordAppError({
          level: 'error',
          source: 'js',
          code: err instanceof Error ? err.name || 'JS_ERROR' : 'JS_ERROR',
          message: ev.message || (err instanceof Error ? err.message : 'Uncaught runtime error'),
          location,
          stack: err instanceof Error ? err.stack : undefined,
        });
        return;
      }

      const target = ev.target as HTMLElement | null;
      if (target && 'tagName' in target) {
        const src =
          (target as HTMLImageElement).src ||
          (target as HTMLLinkElement).href ||
          'unknown resource';
        recordAppError({
          level: 'warn',
          source: 'network',
          code: 'RESOURCE_LOAD_ERROR',
          message: t(
            'Не удалось загрузить ресурс <{}>: {}',
            target.tagName.toLowerCase(),
            redactSensitiveText(src),
          ),
        });
      }
    },
    true,
  );

  window.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
    const reason = ev.reason;
    const isErr = reason instanceof Error;
    recordAppError({
      level: 'error',
      source: 'promise',
      code: isErr ? reason.name || 'UNHANDLED_REJECTION' : 'UNHANDLED_REJECTION',
      message: isErr ? reason.message : `Unhandled rejection: ${formatUnknownArg(reason)}`,
      stack: isErr ? reason.stack : undefined,
    });
  });

  const origConsoleError = console.error.bind(console);
  const origConsoleWarn = console.warn.bind(console);

  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    if (isRecordingInternal) return;
    const firstErr = args.find((a): a is Error => a instanceof Error);
    const msg = args.map(formatUnknownArg).join(' ');
    if (!msg) return;
    recordAppError({
      level: 'error',
      source: 'console',
      code: 'CONSOLE_ERROR',
      message: msg,
      stack: firstErr?.stack,
    });
  };

  console.warn = (...args: unknown[]) => {
    origConsoleWarn(...args);
    if (isRecordingInternal) return;
    const msg = args.map(formatUnknownArg).join(' ');
    if (!msg) return;
    // Filter noisy Vite/React DevTools chatter if any
    if (msg.includes('[vite]') || msg.includes('React DevTools')) return;
    recordAppError({
      level: 'warn',
      source: 'console',
      code: 'CONSOLE_WARN',
      message: msg,
    });
  };
}

export interface DiagnosticReportInput {
  appLogs?: AppErrorLogEntry[];
  systemEvents?: SystemEventLogEntry[];
  anrTelemetry?: AnrTelemetrySnapshot | null;
  settings?: LauncherSettings;
  canStatus?: CanBusStatus;
  obdState?: ObdDiagnosticsState;
  obdEvents?: ObdAlertEvent[];
  deviceFeatures?: DeviceFeaturesSnapshot | null;
  capabilities?: SystemCapabilities;
  launcherStatus?: LauncherStatusSnapshot | null;
  permissionsState?: NativePermissionsSnapshot | null;
  isNativeAndroid?: boolean;
}

function sanitizeSettingsForReport(settings?: LauncherSettings): unknown {
  if (!settings) return null;
  const pinnedRaw = settings.launcherLayout?.pinnedAndroidApps ?? {};
  const pinnedSanitized: Record<string, unknown> = {};
  for (const [pkg, meta] of Object.entries(pinnedRaw)) {
    pinnedSanitized[pkg] = {
      packageName: meta.packageName,
      label: meta.label,
      category: meta.category,
      hasIcon: Boolean(meta.iconDataUrl),
    };
  }
  return {
    ...settings,
    systemSettings: {
      ...settings.systemSettings,
      anrTelemetryEndpoint: settings.systemSettings.anrTelemetryEndpoint
        ? redactSensitiveText(settings.systemSettings.anrTelemetryEndpoint)
        : '',
    },
    mapWeatherSettings: {
      ...settings.mapWeatherSettings,
      tileApiKey: settings.mapWeatherSettings.tileApiKey ? '[REDACTED]' : '',
      orsApiKey: settings.mapWeatherSettings.orsApiKey ? '[REDACTED]' : '',
      gmapsApiKey: settings.mapWeatherSettings.gmapsApiKey ? '[REDACTED]' : '',
    },
    launcherLayout: {
      ...settings.launcherLayout,
      pinnedAndroidApps: pinnedSanitized,
    },
  };
}

export function buildDiagnosticFilename(ext: 'txt' | 'json' = 'txt'): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  return `moondrive-diagnostic-${stamp}.${ext}`;
}

export function buildAnrFilename(ext: 'json' | 'txt' = 'json'): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  return `moondrive-anr-${stamp}.${ext}`;
}

export function isValidHttpsTelemetryUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function maskPhoneInLog(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '***';
  const chars = trimmed.split('');
  const digitIndices: number[] = [];
  chars.forEach((ch, idx) => {
    if (ch >= '0' && ch <= '9') digitIndices.push(idx);
  });
  if (digitIndices.length <= 4) {
    digitIndices.forEach((idx) => {
      chars[idx] = '*';
    });
    return chars.join('').trim() || '***';
  }
  const keepStart = trimmed.startsWith('+') ? 1 : 2;
  const keepEnd = 2;
  for (let i = keepStart; i < digitIndices.length - keepEnd; i += 1) {
    chars[digitIndices[i]] = '*';
  }
  return chars.join('');
}

function redactPhoneTextForLog(text: string): string {
  return text.replace(/\+?[0-9][0-9\s\-()]{4,}[0-9]/g, (match) => maskPhoneInLog(match));
}

export function redactSensitiveText(text: string): string {
  return text
    .replace(
      /([?&](?:api_?key|key|token|access_token|secret|auth|authorization)=)[^&\s"'`]+/gi,
      '$1[REDACTED]',
    )
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]');
}

function sanitizeDetailsObject(details: Record<string, unknown>, redactPhones = false): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (redactPhones && (k === 'contacts' || k === 'callLogs')) continue;
    if (/(apiKey|token|secret|password)/i.test(k) && typeof v === 'string' && v) {
      out[k] = '[REDACTED]';
    } else if (redactPhones && (k === 'number' || k === 'phone') && typeof v === 'string') {
      out[k] = maskPhoneInLog(v);
    } else if (typeof v === 'string') {
      const cleaned = redactSensitiveText(v);
      out[k] = redactPhones ? redactPhoneTextForLog(cleaned) : cleaned;
    } else {
      out[k] = v;
    }
  }
  return out;
}

const DIAGNOSTIC_STORAGE_KEYS = [
  'moondrive_launcher_profile_v1',
  'moondrive_auto_backup_v1',
  'moondrive_road_checklist_v1',
  'moondrive_fm_presets_v1',
  'moondrive_saved_bt_v1',
  'moondrive_weather_location_v1',
  'moondrive_contacts_v1',
  'moondrive_call_logs_v1',
  'moondrive_visualizer_mode_v1',
  'moondrive.runtimeErrorLog.v1',
  'moondrive_github_update_cache_v1',
];

function collectStorageDiagnosticsSnapshot(settings?: LauncherSettings): Record<string, unknown> {
  if (typeof localStorage === 'undefined') {
    return { available: false };
  }
  let totalBytes = 0;
  const keySizes: Record<string, number> = {};
  for (const key of DIAGNOSTIC_STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const len = raw.length * 2;
        keySizes[key] = len;
        totalBytes += len;
      }
    } catch {
      keySizes[key] = -1;
    }
  }

  let autoBackupSavedAt: string | null = null;
  try {
    const rawAuto = localStorage.getItem('moondrive_auto_backup_v1');
    if (rawAuto) {
      const parsed = JSON.parse(rawAuto) as { exportedAt?: unknown };
      if (typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt)) {
        autoBackupSavedAt = new Date(parsed.exportedAt).toISOString();
      }
    }
  } catch {
    autoBackupSavedAt = 'corrupted';
  }

  return {
    available: true,
    trackedKeysCount: Object.keys(keySizes).length,
    estimatedTrackedBytes: totalBytes,
    autoBackupEnabled: settings?.systemSettings.autoBackup ?? null,
    lastBackupAt:
      settings?.systemSettings.lastBackupAt && Number.isFinite(settings.systemSettings.lastBackupAt)
        ? new Date(settings.systemSettings.lastBackupAt).toISOString()
        : null,
    autoBackupSnapshotAt: autoBackupSavedAt,
    keyBytes: keySizes,
  };
}

function tryReadFallbackProfileSettings(): LauncherSettings | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const raw =
      localStorage.getItem('moondrive_launcher_profile_v1') ??
      localStorage.getItem('monodrive_launcher_profile_v1');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as LauncherSettings) : undefined;
  } catch {
    return undefined;
  }
}

export function buildDiagnosticReportText(input: DiagnosticReportInput = {}): string {
  const appLogs = input.appLogs ?? getAppErrorLog();
  const systemEvents = input.systemEvents ?? [];
  const effectiveSettings = input.settings ?? tryReadFallbackProfileSettings();
  const bridgePresent = Boolean(getNativeBridge());
  const issueCount =
    appLogs.filter((e) => e.level === 'error' || e.level === 'warn').length +
    systemEvents.filter(isSystemEventIssue).length;
  const lines: string[] = [];

  lines.push('====================================================================');
  lines.push('MoonDrive Diagnostic & Error Report');
  lines.push('====================================================================');
  lines.push(`App Version:     ${resolveCurrentAppVersion()}`);
  lines.push(`Generated ISO:   ${new Date().toISOString()}`);
  lines.push(`Local Time:      ${new Date().toLocaleString(getAppLocale())}`);
  lines.push(`UI Language:     ${getLang()} (${getAppLocale()})`);
  lines.push(`Runtime Mode:    ${input.isNativeAndroid ?? bridgePresent ? 'Android APK WebView' : 'Browser / PWA'}`);
  lines.push(`Total Issues:    ${issueCount}`);
  if (typeof navigator !== 'undefined') {
    lines.push(`User Agent:      ${navigator.userAgent}`);
    lines.push(`Browser Lang:    ${navigator.language}`);
    lines.push(`Online:          ${String(navigator.onLine)}`);
  }
  if (typeof window !== 'undefined') {
    lines.push(
      `Viewport:        ${window.innerWidth}x${window.innerHeight} (dpr=${window.devicePixelRatio ?? 1})`,
    );
    lines.push(`Location URL:    ${redactSensitiveText(window.location.href)}`);
  }
  lines.push('');

  lines.push(`=== [1] APP RUNTIME ERRORS & LOGS (${appLogs.length}) ===`);
  if (appLogs.length === 0) {
    lines.push('(empty — no JS/React/Console errors recorded)');
  } else {
    for (const item of appLogs) {
      const ts = new Date(item.timestamp).toISOString();
      const countSuffix = item.count && item.count > 1 ? ` (x${item.count})` : '';
      const loc = item.location ? ` @ ${redactSensitiveText(item.location)}` : '';
      lines.push(
        `[${ts}] [${item.level.toUpperCase()}] [${item.source}] ${item.code}${countSuffix}${loc}: ${redactSensitiveText(item.message)}`,
      );
      if (item.stack) {
        lines.push(`  stack: ${redactSensitiveText(item.stack).replace(/\n/g, '\n    ')}`);
      }
      if (item.componentStack) {
        lines.push(`  componentStack: ${redactSensitiveText(item.componentStack).replace(/\n/g, '\n    ')}`);
      }
      if (item.details) {
        try {
          lines.push(`  details: ${JSON.stringify(sanitizeDetailsObject(item.details, false))}`);
        } catch {
          // ignore
        }
      }
    }
  }
  lines.push('');

  lines.push(`=== [2] ANDROID NATIVE SYSTEM EVENTS (${systemEvents.length}) ===`);
  if (systemEvents.length === 0) {
    lines.push('(empty)');
  } else {
    for (const ev of systemEvents) {
      const ts = new Date(ev.timestamp).toISOString();
      const cleanedMsg = redactSensitiveText(ev.message);
      const msg = ev.category === 'phone' ? redactPhoneTextForLog(cleanedMsg) : cleanedMsg;
      lines.push(
        `[${ts}] [${ev.level.toUpperCase()}] [${ev.status}] ${ev.category}/${ev.operation} (${ev.code}): ${msg}`,
      );
      if (ev.details) {
        try {
          const safeDetails = sanitizeDetailsObject(ev.details, ev.category === 'phone');
          lines.push(`  details: ${JSON.stringify(safeDetails)}`);
        } catch {
          // ignore
        }
      }
    }
  }
  lines.push('');

  lines.push('=== [3] DEVICE, CAPABILITIES, LAUNCHER & PERMISSIONS ===');
  if (input.anrTelemetry) {
    const anrSummary = {
      active: input.anrTelemetry.active,
      thresholdMs: input.anrTelemetry.thresholdMs,
      totalStalls: input.anrTelemetry.totalStalls,
      maxStallMs: input.anrTelemetry.maxStallMs,
      persistedCount: input.anrTelemetry.persistedCount,
      lastStallAt: input.anrTelemetry.lastStallAt ?? null,
      lastStallMs: input.anrTelemetry.lastStallMs ?? null,
      lastTopFrame: input.anrTelemetry.lastTopFrame ?? null,
      lastUploadAt: input.anrTelemetry.lastUploadAt ?? null,
      lastUploadOk: input.anrTelemetry.lastUploadOk ?? null,
    };
    lines.push(`anrWatchdog: ${JSON.stringify(anrSummary)}`);
    if (input.anrTelemetry.reports.length > 0) {
      lines.push(`anrPersistedReports (${input.anrTelemetry.reports.length}):`);
      for (const r of input.anrTelemetry.reports.slice(0, 20)) {
        const ts = r.isoTime || new Date(r.timestamp).toISOString();
        lines.push(
          `  [${ts}] stall=${r.stallMs}ms state=${r.threadState || '-'} top=${r.topFrame || '-'}${
            r.recoveredDurationMs ? ` recovered=${r.recoveredDurationMs}ms` : ''
          }`,
        );
        if (r.stack) {
          lines.push(`    stack: ${r.stack.replace(/\n/g, '\n      ')}`);
        }
      }
    }
  }
  if (input.deviceFeatures) {
    lines.push(`deviceFeatures: ${JSON.stringify(input.deviceFeatures, null, 2)}`);
  }
  if (input.capabilities) {
    lines.push(`capabilities: ${JSON.stringify(input.capabilities, null, 2)}`);
  }
  if (input.launcherStatus) {
    lines.push(`launcherStatus: ${JSON.stringify(input.launcherStatus, null, 2)}`);
  }
  if (input.permissionsState) {
    lines.push(
      `permissions: ${JSON.stringify(
        input.permissionsState.permissions.map((p) => ({
          key: p.key,
          status: p.status,
          granted: p.granted,
        })),
      )}`,
    );
  }
  lines.push('');

  if (input.canStatus || input.obdState) {
    lines.push('=== [4] OBD-II / CAN BUS STATE & LOG ===');
    if (input.canStatus) {
      lines.push(`canStatus: ${JSON.stringify(input.canStatus)}`);
    }
    if (input.obdState) {
      lines.push(
        `obdSummary: demo=${input.obdState.demo}, vin=${input.obdState.vin || '-'}, mil=${JSON.stringify(input.obdState.mil)}, dtc=${JSON.stringify(input.obdState.dtc)}, counters=${JSON.stringify(input.obdState.counters)}`,
      );
      if (input.obdEvents && input.obdEvents.length > 0) {
        lines.push(`obdAlerts: ${JSON.stringify(input.obdEvents.slice(0, 20))}`);
      }
      const recentObdLog = input.obdState.log.slice(-60);
      lines.push(`obdBusLog (last ${recentObdLog.length}):`);
      for (const entry of recentObdLog) {
        const ts = new Date(entry.t).toISOString();
        lines.push(`  [${ts}] [${entry.src}/${entry.kind}] ${entry.msg}`);
      }
    }
    lines.push('');
  }

  lines.push('=== [5] STORAGE & BACKUP DIAGNOSTICS ===');
  lines.push(JSON.stringify(collectStorageDiagnosticsSnapshot(effectiveSettings), null, 2));
  lines.push('');

  if (effectiveSettings) {
    lines.push('=== [6] SANITIZED LAUNCHER SETTINGS ===');
    lines.push(JSON.stringify(sanitizeSettingsForReport(effectiveSettings), null, 2));
    lines.push('');
  }

  return lines.join('\n');
}

export interface DiagnosticExportResult {
  ok: boolean;
  message: string;
}

export function exportDiagnosticReportFile(
  content: string,
  filename = buildDiagnosticFilename('txt'),
): DiagnosticExportResult {
  const bridge = getNativeBridge();
  if (bridge?.saveDiagnosticFile) {
    const res = parseBridgeOperationResult(bridge.saveDiagnosticFile(filename, content));
    if (res.status === 'success') {
      return {
        ok: true,
        message: res.message || t('Файл {} сохранён', filename),
      };
    }
    return {
      ok: false,
      message: res.reason || res.message || t('Не удалось сохранить файл на устройство'),
    };
  }

  try {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return {
      ok: true,
      message: t('Файл {} скачан', filename),
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : t('Ошибка скачивания файла'),
    };
  }
}

export async function copyDiagnosticText(text: string): Promise<DiagnosticExportResult> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true, message: t('Лог скопирован в буфер обмена') };
    }
  } catch {
    // Fallback below
  }

  const bridge = getNativeBridge();
  if (bridge?.copyToClipboard) {
    const res = parseBridgeOperationResult(bridge.copyToClipboard('MoonDrive Log', text));
    if (res.status === 'success') {
      return { ok: true, message: res.message || t('Лог скопирован в буфер обмена') };
    }
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok
      ? { ok: true, message: t('Лог скопирован в буфер обмена') }
      : { ok: false, message: t('Буфер обмена недоступен') };
  } catch {
    return { ok: false, message: t('Не удалось скопировать лог') };
  }
}

export async function shareDiagnosticReport(
  title: string,
  content: string,
  filename = buildDiagnosticFilename('txt'),
): Promise<DiagnosticExportResult> {
  const bridge = getNativeBridge();
  if (bridge?.shareDiagnosticText) {
    const res = parseBridgeOperationResult(bridge.shareDiagnosticText(title, content));
    if (res.status === 'success') {
      return { ok: true, message: res.message || t('Открыто меню отправки') };
    }
    return { ok: false, message: res.reason || t('Не удалось открыть отправку') };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([content], filename, { type: 'text/plain' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, files: [file] });
      } else {
        await navigator.share({ title, text: content.slice(0, 100_000) });
      }
      return { ok: true, message: t('Отчёт отправлен') };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, message: t('Отправка отменена') };
      }
    }
  }

  return exportDiagnosticReportFile(content, filename);
}

export interface AnrExportInput {
  anrTelemetry?: AnrTelemetrySnapshot | null;
  systemEvents?: SystemEventLogEntry[];
  appLogs?: AppErrorLogEntry[];
  deviceFeatures?: DeviceFeaturesSnapshot | null;
  isNativeAndroid?: boolean;
}

export function buildAnrReportBundle(input: AnrExportInput = {}) {
  const systemEvents = input.systemEvents ?? [];
  const watchdogEvents = systemEvents.filter(
    (ev) => ev.category === 'watchdog' || ev.category === 'webview',
  );
  const anr = input.anrTelemetry;
  const fallbackReports: AnrReportEntry[] =
    anr?.reports && anr.reports.length > 0
      ? anr.reports
      : watchdogEvents
          .filter((ev) => ev.code === 'MAIN_THREAD_STALL')
          .map((ev) => ({
            id: ev.id,
            timestamp: ev.timestamp,
            isoTime: new Date(ev.timestamp).toISOString(),
            type: 'stall' as const,
            stallMs: typeof ev.details?.stallMs === 'number' ? ev.details.stallMs : 0,
            thresholdMs: typeof ev.details?.thresholdMs === 'number' ? ev.details.thresholdMs : 2500,
            threadState: typeof ev.details?.threadState === 'string' ? ev.details.threadState : undefined,
            topFrame: typeof ev.details?.topFrame === 'string' ? ev.details.topFrame : undefined,
            stack: typeof ev.details?.stack === 'string' ? ev.details.stack : undefined,
          }));

  return {
    format: 'moondrive-anr-telemetry',
    schemaVersion: 1,
    generatedAt: Date.now(),
    generatedIso: new Date().toISOString(),
    appVersion: resolveCurrentAppVersion(),
    runtimeMode: input.isNativeAndroid ?? Boolean(getNativeBridge()) ? 'Android APK WebView' : 'Browser / PWA',
    device: input.deviceFeatures ?? {
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    },
    watchdog: {
      active: anr?.active ?? false,
      thresholdMs: anr?.thresholdMs ?? 2500,
      totalStalls: anr?.totalStalls ?? fallbackReports.length,
      maxStallMs: anr?.maxStallMs ?? 0,
      persistedCount: anr?.persistedCount ?? fallbackReports.length,
      lastStallAt: anr?.lastStallAt ?? fallbackReports[0]?.timestamp ?? null,
      lastStallMs: anr?.lastStallMs ?? fallbackReports[0]?.stallMs ?? null,
      lastTopFrame: anr?.lastTopFrame ?? fallbackReports[0]?.topFrame ?? null,
    },
    reports: fallbackReports,
    relatedSystemEvents: watchdogEvents.slice(0, 40),
    recentAppErrors: (input.appLogs ?? []).slice(0, 20).map((e) => ({
      id: e.id,
      timestamp: e.timestamp,
      level: e.level,
      source: e.source,
      code: e.code,
      message: redactSensitiveText(e.message),
      location: e.location ? redactSensitiveText(e.location) : undefined,
    })),
  };
}

export function buildAnrReportText(input: AnrExportInput = {}): string {
  const bundle = buildAnrReportBundle(input);
  const lines: string[] = [
    '====================================================================',
    'MoonDrive ANRWatchdog Telemetry Report',
    '====================================================================',
    `Generated ISO:   ${bundle.generatedIso}`,
    `App Version:     ${bundle.appVersion}`,
    `Runtime Mode:    ${bundle.runtimeMode}`,
    `Watchdog Active: ${String(bundle.watchdog.active)}`,
    `Threshold (ms):  ${bundle.watchdog.thresholdMs}`,
    `Session Stalls:  ${bundle.watchdog.totalStalls}`,
    `Max Stall (ms):  ${bundle.watchdog.maxStallMs}`,
    `Saved Reports:   ${bundle.reports.length}`,
    '',
    `=== PERSISTED ANR REPORTS (${bundle.reports.length}) ===`,
  ];

  if (bundle.reports.length === 0) {
    lines.push('(no UI thread stalls recorded)');
  } else {
    for (const r of bundle.reports) {
      const ts = r.isoTime || new Date(r.timestamp).toISOString();
      lines.push(
        `[${ts}] stall=${r.stallMs}ms state=${r.threadState || '-'} top=${r.topFrame || '-'}${
          r.recoveredDurationMs ? ` (recovered=${r.recoveredDurationMs}ms)` : ''
        }`,
      );
      if (r.stack) {
        for (const frame of r.stack.split('\n')) {
          lines.push(`  at ${frame}`);
        }
      }
      lines.push('');
    }
  }

  if (bundle.relatedSystemEvents.length > 0) {
    lines.push(`=== WATCHDOG & WEBVIEW EVENTS (${bundle.relatedSystemEvents.length}) ===`);
    for (const ev of bundle.relatedSystemEvents) {
      lines.push(
        `[${new Date(ev.timestamp).toISOString()}] [${ev.level.toUpperCase()}] ${ev.category}/${ev.code}: ${redactSensitiveText(ev.message)}`,
      );
    }
  }

  return lines.join('\n');
}

export function exportAnrReport(
  input: AnrExportInput,
  format: 'json' | 'txt' = 'json',
): DiagnosticExportResult {
  const bridge = getNativeBridge();
  if (bridge?.exportAnrReportFile) {
    const res = parseBridgeOperationResult(bridge.exportAnrReportFile(format));
    if (res.status === 'success') {
      return {
        ok: true,
        message: res.message || t('Отчёт ANR сохранён'),
      };
    }
    return {
      ok: false,
      message: res.reason || res.message || t('Не удалось сохранить отчёт ANR'),
    };
  }

  const content =
    format === 'txt' ? buildAnrReportText(input) : JSON.stringify(buildAnrReportBundle(input), null, 2);
  return exportDiagnosticReportFile(content, buildAnrFilename(format));
}

export async function shareAnrReport(
  input: AnrExportInput,
  format: 'json' | 'txt' = 'json',
): Promise<DiagnosticExportResult> {
  const bridge = getNativeBridge();
  if (bridge?.shareAnrReport) {
    const res = parseBridgeOperationResult(bridge.shareAnrReport(format));
    if (res.status === 'success') {
      return {
        ok: true,
        message: res.message || t('Открыто меню отправки отчёта ANR'),
      };
    }
    return {
      ok: false,
      message: res.reason || res.message || t('Не удалось отправить отчёт ANR'),
    };
  }

  const content =
    format === 'txt' ? buildAnrReportText(input) : JSON.stringify(buildAnrReportBundle(input), null, 2);
  return shareDiagnosticReport('MoonDrive ANR Report', content, buildAnrFilename(format));
}

export async function uploadAnrTelemetry(
  endpointUrl: string,
  input: AnrExportInput,
): Promise<DiagnosticExportResult> {
  const cleanUrl = endpointUrl.trim();
  if (!isValidHttpsTelemetryUrl(cleanUrl)) {
    return {
      ok: false,
      message: t('Укажите корректный HTTPS URL endpoint'),
    };
  }

  const bridge = getNativeBridge();
  if (bridge?.uploadAnrTelemetryAsync) {
    const res = await awaitNativeOperation((requestId) =>
      bridge.uploadAnrTelemetryAsync!(cleanUrl, requestId),
    );
    if (res.status === 'success') {
      return {
        ok: true,
        message: res.message || t('Телеметрия ANR отправлена на endpoint'),
      };
    }
    return {
      ok: false,
      message: res.reason || res.message || t('Не удалось отправить телеметрию ANR'),
    };
  }

  try {
    const payload = buildAnrReportBundle(input);
    const resp = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      return {
        ok: false,
        message: t('Endpoint ответил ошибкой HTTP {}', resp.status),
      };
    }
    return {
      ok: true,
      message: t('Телеметрия ANR отправлена (HTTP {})', resp.status),
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : t('Ошибка сети при отправке телеметрии ANR'),
    };
  }
}
