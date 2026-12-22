import React from 'react';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional label used in fallback UI and error reports (e.g. route name). */
  scope?: string;
  /** Optional custom fallback renderer. */
  fallback?: (error: Error, reset: () => void) => React.ReactNode;
  /** Called after the boundary resets, e.g. to clear route-level state. */
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

const OBSERVABILITY_ENDPOINT =
  (typeof process !== 'undefined' &&
    process.env &&
    process.env.NEXT_PUBLIC_OBSERVABILITY_ENDPOINT) ||
  '/api/observability/errors';

function reportError(error: Error, scope?: string): void {
  try {
    const payload = {
      message: error.message,
      stack: error.stack,
      scope: scope ?? 'unknown',
      timestamp: new Date().toISOString(),
      url: typeof window !== 'undefined' ? window.location.href : undefined,
    };

    if (typeof fetch === 'function') {
      void fetch(OBSERVABILITY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {
        // Reporting must never throw or break the fallback UI.
      });
    }
  } catch {
    // Swallow reporting failures.
  }
}

/**
 * Scoped error boundary for route-level pages. Renders an inline fallback
 * with a retry option so the surrounding shell navigation stays usable.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error): void {
    reportError(error, this.props.scope);
  }

  reset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    const { hasError, error } = this.state;
    const { children, fallback, scope } = this.props;

    if (!hasError) {
      return children;
    }

    if (fallback && error) {
      return fallback(error, this.reset);
    }

    return (
      <div
        role="alert"
        aria-live="assertive"
        style={{
          padding: '2rem',
          margin: '1rem auto',
          maxWidth: '32rem',
          textAlign: 'center',
          border: '1px solid #e5e7eb',
          borderRadius: '0.5rem',
          background: '#fff',
        }}
      >
        <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.125rem' }}>
          Something went wrong
        </h2>
        <p style={{ margin: '0 0 1rem', color: '#4b5563' }}>
          {scope
            ? `We couldn't load the ${scope} page. Please try again.`
            : "We couldn't load this page. Please try again."}
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={this.reset}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '0.375rem',
              border: '1px solid #d1d5db',
              background: '#111827',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.location.reload();
              }
            }}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '0.375rem',
              border: '1px solid #d1d5db',
              background: '#fff',
              color: '#111827',
              cursor: 'pointer',
            }}
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
