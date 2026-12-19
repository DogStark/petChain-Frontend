import axios, { AxiosError } from 'axios';
import type { AxiosRequestConfig } from 'axios';
import { attachAuthRefreshInterceptor } from './tokenRefresh';

type AdapterConfig = AxiosRequestConfig & { headers?: unknown };

function authHeader(config: AdapterConfig): string | null {
  const headers = config.headers as
    | { get?: (name: string) => string | null | undefined }
    | Record<string, unknown>
    | undefined;
  if (!headers) return null;
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get: (name: string) => string | null | undefined }).get('Authorization') ?? null;
  }
  const record = headers as Record<string, unknown>;
  return (record.Authorization as string | undefined) ?? null;
}

describe('auth refresh interceptor', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    fetchMock = jest.fn();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
  });

  afterEach(() => {
    delete (global as unknown as { fetch?: unknown }).fetch;
  });

  function makeClient(adapter: jest.Mock) {
    const instance = axios.create({ baseURL: 'http://api.test' });
    // Real axios adapters (xhr/http/fetch) reject non-2xx responses via
    // settle(); a bare mock adapter that returns {status: 401} would resolve
    // and never reach the response error interceptor. Emulate that behavior.
    instance.defaults.adapter = (async (config: AdapterConfig) => {
      const response = await adapter(config);
      if ((response as { status?: number }).status >= 400) {
        throw new AxiosError(
          `Request failed with status code ${(response as { status: number }).status}`,
          'ERR_BAD_REQUEST',
          config as never,
          null,
          response as never,
        );
      }
      return response;
    }) as unknown as typeof axios.defaults.adapter;
    attachAuthRefreshInterceptor(instance);
    return instance;
  }

  it('performs a single refresh for concurrent 401s and replays all queued requests', async () => {
    localStorage.setItem(
      'auth_tokens',
      JSON.stringify({ accessToken: 'old', refreshToken: 'R1' }),
    );
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ accessToken: 'fresh', refreshToken: 'R2' }),
    });

    // Capture the bearer token at call time: the interceptor mutates
    // config.headers in place, so reading it after the fact would show the
    // refreshed token on the original calls too.
    const seenTokens: (string | null)[] = [];
    const adapter = jest.fn(async (config: AdapterConfig) => {
      const token = authHeader(config);
      seenTokens.push(token);
      if (token !== 'Bearer fresh') {
        return { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { message: 'expired' } };
      }
      return { status: 200, statusText: 'OK', headers: {}, config, data: { ok: true } };
    });
    const client = makeClient(adapter);

    const results = await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);

    // One shared refresh no matter how many requests failed at once.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map(r => r.data)).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(localStorage.getItem('authToken')).toBe('fresh');
    expect(
      JSON.parse(localStorage.getItem('auth_tokens') as string).refreshToken,
    ).toBe('R2');
    // 3 originals went out with no bearer token (and got 401), 3 replays
    // carried the fresh one.
    expect(seenTokens.filter((t) => t === null)).toHaveLength(3);
    expect(seenTokens.filter((t) => t === 'Bearer fresh')).toHaveLength(3);
  });

  it('queues concurrent requests through one failed refresh, clears the session, and reports clearly', async () => {
    localStorage.setItem(
      'auth_tokens',
      JSON.stringify({ accessToken: 'old', refreshToken: 'R1' }),
    );
    localStorage.setItem('authToken', 'old');
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Refresh token expired' }),
    });

    const adapter = jest.fn(async (config: AdapterConfig) => ({
      status: 401,
      statusText: 'Unauthorized',
      headers: {},
      config,
      data: { message: 'expired' },
    }));
    const client = makeClient(adapter);

    const results = await Promise.allSettled([client.get('/a'), client.get('/b')]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const result of results) {
      expect(result.status).toBe('rejected');
      expect((result as PromiseRejectedResult).reason).toEqual(
        expect.objectContaining({
          message: 'Your session has expired. Please sign in again.',
        }),
      );
    }
    // Session ended: tokens purged so the app can log the user out.
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('auth_tokens')).toBeNull();
    expect(localStorage.getItem('auth_user')).toBeNull();
  });

  it('does not attempt a refresh for 401s from auth endpoints', async () => {
    const adapter = jest.fn(async (config: AdapterConfig) => ({
      status: 401,
      statusText: 'Unauthorized',
      headers: {},
      config,
      data: { message: 'Invalid credentials' },
    }));
    const client = makeClient(adapter);

    await expect(client.post('/auth/login', { email: 'a@b.c' })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes successful responses through untouched', async () => {
    const adapter = jest.fn(async (config: AdapterConfig) => ({
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
      data: { ok: true },
    }));
    const client = makeClient(adapter);

    const response = await client.get('/pets');
    expect(response.data).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
