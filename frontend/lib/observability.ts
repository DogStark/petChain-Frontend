export interface ErrorReport {
  message: string;
  stack?: string;
  componentStack?: string;
  scope?: string;
  route?: string;
  timestamp: string;
}

const OBSERVABILITY_ENDPOINT =
  process.env.NEXT_PUBLIC_OBSERVABILITY_ENDPOINT || '/api/observability/errors';

/**
 * Report a caught render/runtime error to the observability endpoint.
 * Never throws: reporting failures must not mask the original error.
 */
export async function reportError(
  error: unknown,
  context: { scope?: string; route?: string; componentStack?: string } = {}
): Promise<void> {
  const err = error instanceof Error ? error : new Error(String(error));

  const payload: ErrorReport = {
    message: err.message,
    stack: err.stack,
    componentStack: context.componentStack,
    scope: context.scope,
    route: context.route ?? (typeof window !== 'undefined' ? window.location.pathname : undefined),
    timestamp: new Date().toISOString(),
  };

  try {
    await fetch(OBSERVABILITY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Swallow reporting errors to avoid cascading failures.
  }
}
