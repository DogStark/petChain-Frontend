import { useCallback, useEffect, useRef, useState } from 'react';

type CacheEntry<T> = {
  data?: T;
  error?: unknown;
  timestamp: number;
  ttl: number;
  promise?: Promise<T>;
};

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

const DEFAULT_TTL = 30_000;

const TTL_BY_ENDPOINT: Array<{ pattern: RegExp; ttl: number }> = [
  { pattern: /\/pets\/[^/]+$/, ttl: 60_000 },
  { pattern: /\/pets(\?|$)/, ttl: 30_000 },
  { pattern: /\/users?\/me$/, ttl: 60_000 },
  { pattern: /\/auth\//, ttl: 0 },
];

export function getCacheTtl(url: string): number {
  for (const { pattern, ttl } of TTL_BY_ENDPOINT) {
    if (pattern.test(url)) return ttl;
  }
  return DEFAULT_TTL;
}

export function invalidateCache(pattern?: string | RegExp): void {
  if (!pattern) {
    cache.clear();
    return;
  }
  const matcher = typeof pattern === 'string' ? new RegExp(pattern) : pattern;
  for (const key of Array.from(cache.keys())) {
    if (matcher.test(key)) cache.delete(key);
  }
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isDev(): boolean {
  return process.env.NODE_ENV !== 'production';
}

function logCacheEvent(url: string, hit: boolean): void {
  if (!isDev()) return;
  // eslint-disable-next-line no-console
  console.debug(`[api-cache] ${hit ? 'HIT' : 'MISS'} ${url}`);
}

export async function fetchWithCache<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isMutation = MUTATION_METHODS.has(method);

  if (isMutation) {
    const result = await fetch(url, options).then((res) => {
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      return res.json() as Promise<T>;
    });
    invalidateCache();
    return result;
  }

  const ttl = getCacheTtl(url);
  const cached = cache.get(url) as CacheEntry<T> | undefined;
  if (cached && ttl > 0 && Date.now() - cached.timestamp < cached.ttl) {
    logCacheEvent(url, true);
    if (cached.error) throw cached.error;
    return cached.data as T;
  }

  const existing = inFlight.get(url) as Promise<T> | undefined;
  if (existing) {
    logCacheEvent(url, true);
    return existing;
  }

  logCacheEvent(url, false);
  const promise = fetch(url, options)
    .then((res) => {
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      return res.json() as Promise<T>;
    })
    .then((data) => {
      if (ttl > 0) {
        cache.set(url, { data, timestamp: Date.now(), ttl });
      }
      return data;
    })
    .catch((error) => {
      cache.set(url, { error, timestamp: Date.now(), ttl: 0 });
      throw error;
    })
    .finally(() => {
      inFlight.delete(url);
    });

  inFlight.set(url, promise);
  return promise;
}

export function useApi<T>(url: string | null, options?: RequestInit) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(undefined);
  const [loading, setLoading] = useState<boolean>(Boolean(url));
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const execute = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError(undefined);
    try {
      const result = await fetchWithCache<T>(url, options);
      if (mountedRef.current) setData(result);
    } catch (err) {
      if (mountedRef.current) setError(err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [url, options]);

  useEffect(() => {
    void execute();
  }, [execute]);

  return { data, error, loading, refetch: execute };
}
