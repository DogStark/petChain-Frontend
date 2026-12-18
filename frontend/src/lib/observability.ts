/**
 * Structured logging + correlation ID utilities for the frontend.
 *
 * - Generates a correlationId per navigation/session.
 * - Attaches it to every outgoing API request via the X-Correlation-Id header.
 * - Emits structured JSON logs and includes the correlationId in error reports.
 */

export const CORRELATION_ID_HEADER = 'X-Correlation-Id';

const CORRELATION_ID_STORAGE_KEY = 'correlationId';

function generateCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let currentCorrelationId: string | null = null;

export function getCorrelationId(): string {
  if (currentCorrelationId) {
    return currentCorrelationId;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(CORRELATION_ID_STORAGE_KEY);
      if (stored) {
        currentCorrelationId = stored;
        return stored;
      }
    } catch {
      // sessionStorage may be unavailable (e.g. privacy mode)
    }
  }
  currentCorrelationId = generateCorrelationId();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(CORRELATION_ID_STORAGE_KEY, currentCorrelationId);
    } catch {
      // ignore storage failures
    }
  }
  return currentCorrelationId;
}

/**
 * Rotate the correlationId (e.g. on navigation) so each navigation can be
 * traced independently while still being correlated to the session.
 */
export function rotateCorrelationId(): string {
  currentCorrelationId = generateCorrelationId();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(CORRELATION_ID_STORAGE_KEY, currentCorrelationId);
    } catch {
      // ignore storage failures
    }
  }
  return currentCorrelationId;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId: string;
  [key: string]: unknown;
}

function emitStructuredLog(level: LogLevel, message: string, context?: Record<string, unknown>): StructuredLogEntry {
  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    correlationId: getCorrelationId(),
    ...context,
  };
  const serialized = JSON.stringify(entry);
  switch (level) {
    case 'error':
      console.error(serialized);
      break;
    case 'warn':
      console.warn(serialized);
      break;
    case 'debug':
      console.debug(serialized);
      break;
    default:
      console.info(serialized);
  }
  return entry;
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => emitStructuredLog('debug', message, context),
  info: (message: string, context?: Record<string, unknown>) => emitStructuredLog('info', message, context),
  warn: (message: string, context?: Record<string, unknown>) => emitStructuredLog('warn', message, context),
  error: (message: string, context?: Record<string, unknown>) => emitStructuredLog('error', message, context),
};

/**
 * Attach the correlationId header to outgoing API requests.
 * Works with fetch and with RequestInit objects passed to API clients.
 */
export function withCorrelationId(init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  if (!headers.has(CORRELATION_ID_HEADER)) {
    headers.set(CORRELATION_ID_HEADER, getCorrelationId());
  }
  return { ...init, headers };
}

/**
 * Fetch wrapper that always attaches the X-Correlation-Id header.
 */
export function correlatedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, withCorrelationId(init));
}

export interface ErrorReport {
  message: string;
  stack?: string;
  correlationId: string;
  timestamp: string;
  url?: string;
  [key: string]: unknown;
}

/**
 * Report an error to the observability endpoint, including the correlationId.
 */
export function reportError(error: unknown, context?: Record<string, unknown>): ErrorReport {
  const err = error instanceof Error ? error : new Error(String(error));
  const report: ErrorReport = {
    message: err.message,
    stack: err.stack,
    correlationId: getCorrelationId(),
    timestamp: new Date().toISOString(),
    url: typeof window !== 'undefined' ? window.location.href : undefined,
    ...context,
  };
  emitStructuredLog('error', err.message, { stack: err.stack, ...context });
  const endpoint = process.env.NEXT_PUBLIC_OBSERVABILITY_ENDPOINT;
  if (endpoint && typeof fetch === 'function') {
    try {
      void fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [CORRELATION_ID_HEADER]: report.correlationId,
        },
        body: JSON.stringify(report),
        keepalive: true,
      }).catch(() => {
        // Swallow reporting failures to avoid recursive error loops
      });
    } catch {
      // ignore
    }
  }
  return report;
}
