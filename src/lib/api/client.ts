import { parseApiError } from './errors';
import { endSessionExpired, refreshAccessToken } from './tokenRefresh';
import { getApiBaseUrl } from './apiBaseUrl';

export type ApiErrorKind = 'auth' | 'http' | 'abort';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly body: unknown;

  constructor(kind: ApiErrorKind, message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.body = body;
  }
}

export interface RequestOptions {
  method?: string;
  /** Pre-serialised request body (JSON string). */
  body?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Send the request without an Authorization header. */
  skipAuth?: boolean;
  /** Never attempt a token refresh/replay for this request. */
  skipRefresh?: boolean;
}

export interface ApiClientAuth {
  getAccessToken: () => string | null | undefined;
  refresh: () => Promise<string | null>;
  onAuthFailure?: () => void;
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  auth?: ApiClientAuth;
}

const AUTH_ENDPOINT_RE = /\/auth\/(login|register|refresh|logout)(?:[/?]|$)/;

function messageFromBody(body: unknown, fallback: string): string {
  if (
    typeof body === 'object' &&
    body !== null &&
    'message' in body &&
    typeof (body as { message?: unknown }).message === 'string'
  ) {
    return (body as { message: string }).message;
  }
  return fallback;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly auth?: ApiClientAuth;
  private refreshPromise: Promise<string | null> | null = null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.auth = options.auth;
  }

  /**
   * Run at most one refresh at a time. Concurrent 401s (several requests
   * failing while the token is expired) all await the same promise, so the
   * rotating refresh token is spent exactly once.
   */
  private refreshOnce(): Promise<string | null> {
    if (!this.refreshPromise) {
      this.refreshPromise = Promise.resolve()
        .then(() => this.auth?.refresh?.() ?? null)
        .catch(() => null)
        .finally(() => {
          this.refreshPromise = null;
        });
    }
    return this.refreshPromise;
  }

  private async parseBody<T>(response: Response): Promise<T | undefined> {
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (text === '') return undefined;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  private async send(
    path: string,
    requestOptions: RequestOptions,
    token: string | null,
  ): Promise<Response> {
    const headers = new Headers(requestOptions.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (requestOptions.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const url = this.baseUrl
      ? `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`
      : path;
    try {
      return await this.fetchImpl(url, {
        method: requestOptions.method ?? 'GET',
        headers,
        body: requestOptions.body,
        signal: requestOptions.signal,
      });
    } catch (error) {
      if (
        (error instanceof DOMException && error.name === 'AbortError') ||
        requestOptions.signal?.aborted
      ) {
        throw new ApiError('abort', 'Request aborted', 0);
      }
      throw error;
    }
  }

  async request<T = unknown>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const token = requestOptions.skipAuth ? null : (this.auth?.getAccessToken() ?? null);
    let response = await this.send(path, requestOptions, token);

    const autoRefresh =
      !requestOptions.skipAuth &&
      !requestOptions.skipRefresh &&
      response.status === 401 &&
      !!this.auth?.refresh &&
      !AUTH_ENDPOINT_RE.test(path);

    if (autoRefresh) {
      const refreshed = await this.refreshOnce();
      if (refreshed) {
        // Replay once with the fresh token; a second 401 falls through below.
        response = await this.send(path, requestOptions, refreshed);
      } else {
        const body = await this.parseBody(response);
        this.auth?.onAuthFailure?.();
        throw new ApiError(
          'auth',
          messageFromBody(body, 'Your session has expired. Please sign in again.'),
          401,
          body,
        );
      }
    }

    if (!response.ok) {
      const body = await this.parseBody(response);
      const kind: ApiErrorKind = response.status === 401 || response.status === 403 ? 'auth' : 'http';
      const message = messageFromBody(body, `Request failed with status ${response.status}`);
      throw new ApiError(kind, message, response.status, body);
    }

    return (await this.parseBody(response)) as T;
  }

  get<T = unknown>(path: string, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...requestOptions, method: 'GET' });
  }

  post<T = unknown>(path: string, body?: unknown, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  put<T = unknown>(path: string, body?: unknown, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: 'PUT',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  patch<T = unknown>(path: string, body?: unknown, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: 'PATCH',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  delete<T = unknown>(path: string, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...requestOptions, method: 'DELETE' });
  }
}

let accessToken: string | null = null;

/** Store the current access token for the shared {@link apiClient}. */
export function setApiAccessToken(token: string | null): void {
  accessToken = token;
}

/**
 * Shared client used by `./auth`. Reads the bearer token from localStorage
 * (the same source the axios modules use), refreshes through the single-flight
 * {@link refreshAccessToken}, and ends the session with a clear message when
 * the refresh fails.
 */
export const apiClient = new ApiClient({
  baseUrl: getApiBaseUrl(),
  auth: {
    getAccessToken: () => {
      if (accessToken) return accessToken;
      try {
        return localStorage.getItem('authToken');
      } catch {
        return null;
      }
    },
    refresh: async () => {
      const token = await refreshAccessToken();
      accessToken = token;
      return token;
    },
    onAuthFailure: () => {
      accessToken = null;
      endSessionExpired();
    },
  },
});

/** Fetch helper that throws a typed error for non-OK responses. */
export async function request(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (!response.ok) {
    throw await parseApiError(response);
  }
  return response;
}
