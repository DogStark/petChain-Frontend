import type { AxiosInstance } from 'axios';
import { getApiBaseUrl } from './apiBaseUrl';

let refreshPromise: Promise<string | null> | null = null;

async function performRefresh(): Promise<string | null> {
  try {
    const raw = localStorage.getItem('auth_tokens');
    const refreshToken = raw ? (JSON.parse(raw) as { refreshToken?: unknown })?.refreshToken : null;
    if (typeof refreshToken !== 'string' || !refreshToken) return null;

    const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return null;

    const data = (await response.json().catch(() => null)) as {
      accessToken?: unknown;
      refreshToken?: unknown;
    } | null;
    const accessToken = data?.accessToken;
    if (typeof accessToken !== 'string' || !accessToken) return null;
    const nextRefreshToken =
      typeof data?.refreshToken === 'string' && data.refreshToken ? data.refreshToken : refreshToken;

    try {
      localStorage.setItem('authToken', accessToken);
      localStorage.setItem(
        'auth_tokens',
        JSON.stringify({ accessToken, refreshToken: nextRefreshToken }),
      );
    } catch {
      // localStorage unavailable — refresh still succeeded for this request.
    }
    return accessToken;
  } catch {
    return null;
  }
}

/**
 * Exchange the stored refresh token for a new access token.
 *
 * Single-flight: concurrent callers (any number of axios instances hitting 401
 * at the same time) share one in-flight refresh request, so the rotating
 * refresh token is only spent once. Resolves with the new access token, or
 * `null` when the refresh failed (missing/expired refresh token, network
 * error, rejected by the server).
 */
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

/**
 * End the session after a failed refresh: purge the stored tokens and send the
 * user to the login page with a clear explanation. Idempotent — repeated calls
 * (several queued 401s resolving to the same failed refresh) are harmless.
 */
export function endSessionExpired(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of ['authToken', 'auth_tokens', 'auth_user']) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  try {
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login?error=session_expired');
    }
  } catch {
    // jsdom and other non-navigating environments.
  }
}

/** Auth endpoints whose 401s must never trigger a refresh/replay. */
function isAuthEndpoint(config: { baseURL?: unknown; url?: unknown }): boolean {
  const target = `${typeof config.baseURL === 'string' ? config.baseURL : ''}${
    typeof config.url === 'string' ? config.url : ''
  }`;
  return /\/auth\/(login|register|refresh|logout)(?:[/?]|$)/.test(target);
}

/**
 * Attach the 401 refresh/replay interceptor to an axios instance.
 *
 * On a 401 the interceptor awaits the shared single-flight refresh, replays
 * the original request once with the new bearer token, and logs the user out
 * with a clear message when the refresh fails. Requests are never dropped:
 * callers stay pending until the refresh settles.
 */
export function attachAuthRefreshInterceptor(api: AxiosInstance): void {
  api.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      const err = error as {
        config?: Record<string, unknown> & {
          headers?: Record<string, unknown> & { set?: (k: string, v: string) => void };
          _retried?: boolean;
        };
        response?: { status?: number };
      };
      const config = err?.config;
      const status = err?.response?.status;
      if (status !== 401 || !config || config._retried || isAuthEndpoint(config)) {
        return Promise.reject(error);
      }
      config._retried = true;

      const token = await refreshAccessToken();
      if (!token) {
        endSessionExpired();
        return Promise.reject(new Error('Your session has expired. Please sign in again.'));
      }

      if (config.headers && typeof config.headers.set === 'function') {
        config.headers.set('Authorization', `Bearer ${token}`);
      } else {
        config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
      }
      return api.request(config as Parameters<typeof api.request>[0]);
    },
  );
}
