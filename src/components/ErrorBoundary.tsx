import React from 'react';
import { AlertTriangle, Copy, Download, RotateCcw } from 'lucide-react';
import {
  buildDiagnosticFilename,
  buildDiagnosticReportText,
  copyDiagnosticText,
  exportDiagnosticReportFile,
  recordAppError,
} from '../utils/errorLog';
import { getNativeBridge, parseBridgePayload } from '../utils/nativeBridge';
import type { SystemEventLogEntry } from '../types/nativeBridge';
import { t, useLang } from '../utils/i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  stack?: string;
  exportNotice?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || t('Непредвиденная ошибка интерфейса лаунчера'),
      stack: error.stack,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    recordAppError({
      level: 'error',
      source: 'react',
      code: error.name || 'REACT_RENDER_CRASH',
      message: error.message || t('Непредвиденная ошибка интерфейса лаунчера'),
      stack: error.stack,
      componentStack: errorInfo.componentStack ?? undefined,
    });
  }

  private buildCrashReport(): string {
    const rawSystemEvents = parseBridgePayload<SystemEventLogEntry[]>(
      getNativeBridge()?.getSystemEvents?.(),
    );
    return buildDiagnosticReportText({
      systemEvents: Array.isArray(rawSystemEvents) ? rawSystemEvents : [],
    });
  }

  private handleDownloadCrashLog = () => {
    const report = this.buildCrashReport();
    const res = exportDiagnosticReportFile(report, buildDiagnosticFilename('txt'));
    this.setState({ exportNotice: res.message });
  };

  private handleCopyCrashLog = async () => {
    const report = this.buildCrashReport();
    const res = await copyDiagnosticText(report);
    this.setState({ exportNotice: res.message });
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          message={this.state.message}
          stack={this.state.stack}
          exportNotice={this.state.exportNotice}
          onDownloadCrashLog={this.handleDownloadCrashLog}
          onCopyCrashLog={() => void this.handleCopyCrashLog()}
        />
      );
    }

    return this.props.children;
  }
}

function ErrorFallback({
  message,
  stack,
  exportNotice,
  onDownloadCrashLog,
  onCopyCrashLog,
}: {
  message: string;
  stack?: string;
  exportNotice?: string;
  onDownloadCrashLog: () => void;
  onCopyCrashLog: () => void;
}) {
  useLang();
  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[#F6F6F6] dark:bg-[#121212] text-[#1A1A1A] dark:text-[#FFFFFF] p-6">
      <div className="max-w-lg w-full bg-white dark:bg-[#1A1A1A] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-3 text-[#E8613D]">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <h1 className="font-display text-lg font-semibold">{t('Сбой модуля MoonDrive')}</h1>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 break-words">{message}</p>
        {stack && (
          <pre className="text-[11px] font-mono-tabular bg-zinc-100 dark:bg-[#222222] border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 max-h-36 overflow-auto text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-all">
            {stack.slice(0, 600)}
          </pre>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1A1A1A] dark:bg-[#FFFFFF] text-white dark:text-[#1A1A1A] font-medium text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {t('Перезагрузить лаунчер')}
          </button>
          <button
            type="button"
            onClick={onDownloadCrashLog}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('Скачать лог (.txt)')}
          </button>
          <button
            type="button"
            onClick={onCopyCrashLog}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            {t('Копировать')}
          </button>
        </div>
        {exportNotice && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{exportNotice}</p>
        )}
      </div>
    </div>
  );
}
