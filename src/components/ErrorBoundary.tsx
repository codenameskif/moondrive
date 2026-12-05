import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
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
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-[#F4F4F5] dark:bg-[#0B0B0D] text-[#111113] dark:text-[#F4F4F6] p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#D71921]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-lg font-semibold">Сбой модуля MoonDrive</h1>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111113] dark:bg-white text-white dark:text-[#111113] font-medium text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Перезагрузить лаунчер
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
