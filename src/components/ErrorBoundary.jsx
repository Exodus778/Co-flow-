/**
 * ErrorBoundary — keeps a runtime crash from turning the app into a blank page.
 *
 * Renders a themed recovery card with the error message, plus a reload action.
 * (The pre-mount equivalent lives in index.html for the case where the bundle
 * never executes at all.)
 */

import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep the console useful for debugging without shipping error reporting.
    console.error('[CoFlow] render error:', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md rounded-xl2 border border-line/80 bg-surface p-6">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-accent2">
            Something broke
          </p>
          <h1 className="mt-2 text-lg font-semibold text-ink">CoFlow hit an unexpected error</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Your goals and streak are safe in local storage. Reload to pick up where you left off.
          </p>
          <pre className="mt-4 max-h-32 overflow-auto rounded-lg border border-line/70 bg-elevated/60 p-3 text-[0.68rem] leading-relaxed text-muted">
            {String(error?.message || error)}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-accent text-sm font-semibold text-onaccent"
          >
            Reload CoFlow
          </button>
        </div>
      </div>
    );
  }
}
