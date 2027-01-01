import React from 'react';
import { DEFAULT_LANGUAGE, translate } from '../lib/i18n';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || translate(DEFAULT_LANGUAGE, 'errorBoundary.fallbackMessage'),
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F2EC] px-6 py-16">
          <div className="max-w-lg w-full bg-white p-8 border border-[#1C201E]/10">
            <p className="text-xs text-[#5A625D] mb-2">
              {translate(DEFAULT_LANGUAGE, 'errorBoundary.eyebrow')}
            </p>
            <h1 className="font-display text-2xl text-[#1A3C2F] mb-3">
              {translate(DEFAULT_LANGUAGE, 'errorBoundary.title')}
            </h1>
            <p className="text-sm text-[#5A625D] leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-medium bg-[#1A3C2F] text-white hover:bg-[#122920] transition-colors cursor-pointer"
            >
              {translate(DEFAULT_LANGUAGE, 'errorBoundary.reload')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
