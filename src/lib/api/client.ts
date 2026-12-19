export type ApiErrorKind = "http" | "auth" | "abort" | "network";

export class ApiError extends Error {
  kind: ApiErrorKind;
  status?: number;
  body?: unknown;

  constructor(kind: ApiErrorKind, message: string, status?: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.body = body;
  }
}

export interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  skipRefresh?: boolean;
}

export interface AuthHooks {
  getAccessToken: () => string | null;
  refresh: () => Promise<string | null>;
  onAuthFailure?: () => void;
}

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  auth?: AuthHooks;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export class ApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly auth?: AuthHooks;
  private refreshPromise: Promise<string | null> | null = null;

  constructor(options: ApiClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = options.baseUrl ?? "";
    this.auth = options.auth;
  }

  private buildUrl(path: string): string {
    if (path.startsWith("http")) return path;
    return `${this.baseUrl}${path}`;
  }

  private async parseBody<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  private async send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
    const headers = new Headers(options.headers);
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return this.fetchImpl(this.buildUrl(path), {
      ...options,
      headers,
    });
  }

  private async refreshOnce(): Promise<string | null> {
    if (!this.auth) return null;
    if (!this.refreshPromise) {
      this.refreshPromise = this.auth
        .refresh()
        .then((token) => {
          if (!token) {
            this.auth?.onAuthFailure?.();
          }
          return token;
        })
        .finally(() => {
          this.refreshPromise = null;
        });
    }
    return this.refreshPromise;
  }

  async request<T = unknown>(path: string, requestOptions: RequestOptions = {}): Promise<T> {
    const token = requestOptions.skipAuth ? null : this.auth?.getAccessToken?.() ?? null;
    let response: Response;
    try {
      response = await this.send(path, requestOptions, token);
    } catch (error) {
      if (isAbortError(error)) {
        throw new ApiError("abort", "Request was aborted");
      }
      throw new ApiError("network", error instanceof Error ? error.message : "Network request failed");
    }

    if (response.status === 401 && !requestOptions.skipAuth && !requestOptions.skipRefresh && this.auth) {
      const refreshed = await this.refreshOnce();
      if (refreshed) {
        try {
          response = await this.send(path, requestOptions, refreshed);
        } catch (error) {
          if (isAbortError(error)) {
            throw new ApiError("abort", "Request was aborted");
          }
          throw new ApiError("network", error instanceof Error ? error.message : "Network request failed");
        }
      } else {
        throw new ApiError("auth", "Session expired. Please log in again.", 401);
      }
    }

    if (!response.ok) {
      let body: unknown;
      try {
        body = await this.parseBody(response);
      } catch {
        body = undefined;
      }
      const kind: ApiErrorKind =
        response.status === 401 || response.status === 403 ? "auth" : "http";
      const message =
        (typeof body === "object" &&
          body !== null &&
          "message" in body &&
          typeof (body as { message?: unknown }).message === "string" &&
          (body as { message: string }).message) ||
        (kind === "auth" ? "Session expired. Please log in again." : `Request failed with status ${response.status}`);
      if (kind === "auth" && response.status === 401) {
        this.auth?.onAuthFailure?.();
      }
      throw new ApiError(kind, message, response.status, body);
    }

    return this.parseBody<T>(response);
  }

  get<T = unknown>(path: string, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...requestOptions, method: "GET" });
  }

  post<T = unknown>(path: string, body?: unknown, requestOptions: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  put<T = unknown>(path: string, body?: unknown, requestOptions: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: "PUT",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  patch<T = unknown>(path: string, body?: unknown, requestOptions: RequestOptions = {}): Promise<T> {
    return this.request<T>(path, {
      ...requestOptions,
      method: "PATCH",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  delete<T = unknown>(path: string, requestOptions?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...requestOptions, method: "DELETE" });
  }
}

export const apiClient = new ApiClient();

export async function request(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (!response.ok) {
    throw new ApiError(
      response.status === 401 || response.status === 403 ? "auth" : "http",
      `Request failed with status ${response.status}`,
      response.status,
    );
  }
  return response;
}
