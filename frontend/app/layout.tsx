'use client';

'use client';

import React, { Component, ErrorInfo, ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import './globals.css';

const RTL_LOCALES = ['ar', 'he', 'fa', 'ur'];

interface RouteErrorBoundaryProps {
  children: ReactNode;
  routeKey?: string;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function reportError(error: Error, errorInfo: ErrorInfo, routeKey?: string): void {
  const endpoint = process.env.NEXT_PUBLIC_OBSERVABILITY_ENDPOINT;
  if (!endpoint) {
    return;
  }

  try {
    const payload = {
      message: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
      route: routeKey ?? (typeof window !== 'undefined' ? window.location.pathname : undefined),
      timestamp: new Date().toISOString(),
    };

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      navigator.sendBeacon(endpoint, blob);
      return;
    }

    void fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Reporting failures must never break the UI.
    });
  } catch {
    // Swallow reporting errors to keep the fallback usable.
  }
}

class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    reportError(error, errorInfo, this.props.routeKey);
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.routeKey !== this.props.routeKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            padding: '2rem',
            margin: '1rem auto',
            maxWidth: '32rem',
            textAlign: 'center',
          }}
        >
          <h2 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Something went wrong</h2>
          <p style={{ opacity: 0.8 }}>
            This page ran into an unexpected error. You can try again, or reload the page if the
            problem persists.
          </p>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" onClick={this.handleRetry}>
              Try again
            </button>
            <button type="button" onClick={this.handleReload}>
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language || 'en';
  const isRtl = RTL_LOCALES.includes(locale.split('-')[0]);

  useEffect(() => {
    const dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', locale);
  }, [isRtl, locale]);

  return (
    <html lang={locale} dir={isRtl ? 'rtl' : 'ltr'}>
      <body className={isRtl ? 'rtl' : 'ltr'}>
        <RouteErrorBoundary>{children}</RouteErrorBoundary>
      </body>
    </html>
  );
}
