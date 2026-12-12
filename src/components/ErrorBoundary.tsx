import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error?.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message) as {error?: string; operationType?: string};
      if (parsed && parsed.error) {
        message = `Cloud sync error (${parsed.operationType || 'operation'}): ${parsed.error}`;
      }
    } catch {
      // keep original message
    }
    return {hasError: true, message};
  }

  componentDidCatch(error: Error) {
    console.error('JEECRUSH 2.0 ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F6F7FB] dark:bg-[#090E1A]">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/25 bg-white dark:bg-[#10182B] p-6 text-center shadow-lg">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
              Something interrupted JEECRUSH 2.0
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
