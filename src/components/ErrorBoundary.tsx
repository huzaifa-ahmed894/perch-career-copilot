import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally avoid logging personal data or raw internal errors
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--perch-bg)] text-[var(--perch-ink)]">
          <div className="perch-card max-w-md w-full p-8 text-center space-y-5">
            <div className="mx-auto w-12 h-12 rounded-[16px] bg-[var(--perch-danger)]/10 text-[var(--perch-danger)] flex items-center justify-center">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="font-heading text-xl font-semibold">Something went wrong</h1>
              <p className="text-sm text-[var(--perch-ink-muted)] leading-relaxed">
                Your workspace ran into an unexpected issue. Refresh the page to continue safely.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="perch-btn inline-flex items-center justify-center gap-2 px-6 py-3 perch-primary  text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--perch-accent)] focus-visible:ring-offset-2"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Reload Perch</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
