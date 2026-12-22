import type { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from "axios";

type TokenGetter = () => string | null;
type TokenRefresher = () => Promise<string | null>;
type LogoutHandler = (message: string) => void;

interface PendingRequest {
  resolve: (token: string | null) => void;
  reject: (error: unknown) => void;
}

interface RefreshState {
  isRefreshing: boolean;
  queue: PendingRequest[];
}

const states = new WeakMap<AxiosInstance, RefreshState>();

function getState(instance: AxiosInstance): RefreshState {
  const existing = states.get(instance);
  if (existing) return existing;
  const created = { isRefreshing: false, queue: [] as PendingRequest[] };
  states.set(instance, created);
  return created;
}

function enqueue(state: RefreshState): Promise<string | null> {
  return new Promise((resolve, reject) => {
    state.queue.push({ resolve, reject });
  });
}

function flush(state: RefreshState, token: string | null, error?: unknown) {
  const pending = state.queue.splice(0, state.queue.length);
  for (const item of pending) {
    if (error) item.reject(error);
    else item.resolve(token);
  }
}

/**
 * Adds a 401 interceptor with single-flight refresh + queued replay.
 * On refresh failure it triggers logout with a clear message.
 */
export function attachAxiosAuthInterceptor(
  instance: AxiosInstance,
  opts: {
    getAccessToken: TokenGetter;
    refreshAccessToken: TokenRefresher;
    onLogout: LogoutHandler;
  },
): void {
  instance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    const token = opts.getAccessToken();
    if (token) {
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const status = error.response?.status;
      const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
      if (status !== 401 || !original || original._retry) {
        return Promise.reject(error);
      }

      const state = getState(instance);
      if (state.isRefreshing) {
        try {
          const token = await enqueue(state);
          if (!token) throw error;
          original._retry = true;
          original.headers = original.headers ?? {};
          (original.headers as Record<string, string>).Authorization = `Bearer ${token}`;
          return instance(original);
        } catch (e) {
          return Promise.reject(e);
        }
      }

      original._retry = true;
      state.isRefreshing = true;
      try {
        const token = await opts.refreshAccessToken();
        if (!token) {
          const authError = new Error("Session expired. Please log in again.");
          flush(state, null, authError);
          opts.onLogout(authError.message);
          return Promise.reject(authError);
        }
        flush(state, token);
        original.headers = original.headers ?? {};
        (original.headers as Record<string, string>).Authorization = `Bearer ${token}`;
        return instance(original);
      } catch (refreshError) {
        const message = "Session expired. Please log in again.";
        const authError = new Error(message);
        flush(state, null, authError);
        opts.onLogout(message);
        return Promise.reject(authError);
      } finally {
        state.isRefreshing = false;
      }
    },
  );
}
