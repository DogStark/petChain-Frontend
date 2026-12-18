// Structured logging + correlation ID propagation for outgoing API requests.
// Issue #1534: every request carries X-Correlation-Id and logs are structured JSON.

export interface StructuredLogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  correlationId: string;
  [key: string]: unknown;
}

const CORRELATION_ID_STORAGE_KEY = 'app.correlationId';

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

// Generate a fresh correlation ID per navigation/session boundary.
export function resetCorrelationId(): string {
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

export function logStructured(
  level: StructuredLogEntry['level'],
  message: string,
  fields: Record<string, unknown> = {}
): void {
  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    correlationId: getCorrelationId(),
    ...fields,
  };
  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

export interface ApiRequestOptions extends RequestInit {
  correlationId?: string;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const correlationId = options.correlationId || getCorrelationId();
  const headers = new Headers(options.headers || {});
  headers.set('X-Correlation-Id', correlationId);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const startedAt = Date.now();

  logStructured('info', 'api.request', {
    method: options.method || 'GET',
    url,
    correlationId,
  });

  try {
    const response = await fetch(url, { ...options, headers });
    const durationMs = Date.now() - startedAt;

    if (!response.ok) {
      logStructured('error', 'api.response.error', {
        method: options.method || 'GET',
        url,
        status: response.status,
        durationMs,
        correlationId,
      });
      throw new Error(`Request failed with status ${response.status}`);
    }

    logStructured('info', 'api.response', {
      method: options.method || 'GET',
      url,
      status: response.status,
      durationMs,
      correlationId,
    });

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return (await response.json()) as T;
    }
    return (await response.text()) as unknown as T;
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    logStructured('error', 'api.request.failed', {
      method: options.method || 'GET',
      url,
      durationMs,
      correlationId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

// Report errors to the observability endpoint with the correlation ID attached.
export async function reportError(
  error: Error | unknown,
  context: Record<string, unknown> = {}
): Promise<void> {
  const correlationId = getCorrelationId();
  const payload = {
    timestamp: new Date().toISOString(),
    correlationId,
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
    ...context,
  };

  logStructured('error', 'error.report', payload);

  const endpoint = process.env.NEXT_PUBLIC_OBSERVABILITY_ENDPOINT;
  if (!endpoint) {
    return;
  }

  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-Id': correlationId,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Never throw from error reporting
  }
}
