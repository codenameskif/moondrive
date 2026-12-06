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
      message: error.message || 'Непредвиденная ошибка интерфейса лаунчера',
      stack: error.stack,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    recordAppError({
      level: 'error',
      source: 'react',
      code: error.name || 'REACT_RENDER_CRASH',
      message: error.message || 'Непредвиденная ошибка интерфейса лаунчера',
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
        <div className="h-screen w-screen flex items-center justify-center bg-[#F4F4F5] dark:bg-[#1B1D23] text-[#111113] dark:text-[#F4F4F6] p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#2A2D36] border border-zinc-200 dark:border-zinc-700 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#D71921]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-lg font-semibold">Сбой модуля MoonDrive</h1>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 break-words">{this.state.message}</p>
            {this.state.stack && (
              <pre className="text-[11px] font-mono-tabular bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 max-h-36 overflow-auto text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-all">
                {this.state.stack.slice(0, 600)}
              </pre>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111113] dark:bg-white text-white dark:text-[#111113] font-medium text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Перезагрузить лаунчер
              </button>
              <button
                type="button"
                onClick={this.handleDownloadCrashLog}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Скачать лог (.txt)
              </button>
              <button
                type="button"
                onClick={() => void this.handleCopyCrashLog()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#333742] border border-zinc-200 dark:border-zinc-700 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Копировать
              </button>
            </div>
            {this.state.exportNotice && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{this.state.exportNotice}</p>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
