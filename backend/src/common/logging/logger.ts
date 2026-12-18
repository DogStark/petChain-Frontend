import { AsyncLocalStorage } from 'node:async_hooks';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  correlationId?: string;
  [key: string]: unknown;
}

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId?: string;
  context?: Record<string, unknown>;
}

const correlationStorage = new AsyncLocalStorage<LogContext>();

export const CORRELATION_ID_HEADER = 'x-correlation-id';

export function getCorrelationId(): string | undefined {
  return correlationStorage.getStore()?.correlationId;
}

export function getLogContext(): LogContext {
  return correlationStorage.getStore() ?? {};
}

/**
 * Run a function with a correlation ID bound to the async context so every
 * log entry emitted during the request carries the same correlationId.
 */
export function runWithCorrelationId<T>(correlationId: string, fn: () => T): T {
  return correlationStorage.run({ correlationId }, fn);
}

/**
 * Extract the correlation ID from incoming request headers, generating a new
 * one when the client did not supply it.
 */
export function resolveCorrelationId(headers: Headers | Record<string, string | string[] | undefined>): string {
  let incoming: string | undefined;
  if (typeof (headers as Headers).get === 'function') {
    incoming = (headers as Headers).get(CORRELATION_ID_HEADER) ?? undefined;
  } else {
    const raw = (headers as Record<string, string | string[] | undefined>)[CORRELATION_ID_HEADER];
    incoming = Array.isArray(raw) ? raw[0] : raw;
  }
  return incoming && incoming.trim().length > 0 ? incoming.trim() : generateCorrelationId();
}

export function generateCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const store = correlationStorage.getStore();
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  if (store?.correlationId) {
    entry.correlationId = store.correlationId;
  }
  const mergedContext = { ...store, ...context };
  delete mergedContext.correlationId;
  if (Object.keys(mergedContext).length > 0) {
    entry.context = mergedContext;
  }
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => write('debug', message, context),
  info: (message: string, context?: Record<string, unknown>) => write('info', message, context),
  warn: (message: string, context?: Record<string, unknown>) => write('warn', message, context),
  error: (message: string, context?: Record<string, unknown>) => write('error', message, context),
};

export default logger;
