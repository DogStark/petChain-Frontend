// Shared API client with request deduplication, TTL caching, and dev cache logging.

export type CacheTTL = number;

const DEFAULT_TTL: CacheTTL = 30_000;

const TTL_BY_ENDPOINT: Array<{ pattern: RegExp; ttl: CacheTTL }> = [
  { pattern: /^\/pets\/[^/]+$/, ttl: 60_000 },
  { pattern: /^\/pets(\?|$)/, ttl: 30_000 },
  { pattern: /^\/users\/me$/, ttl: 60_000 },
  { pattern: /^\/users(\?|$)/, ttl: 30_000 },
  { pattern: /^\/applications(\?|$)/, ttl: 15_000 },
  { pattern: /^\/stats(\?|$)/, ttl: 120_000 },
];

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

const isDev = process.env.NODE_ENV !== 'production';

function resolveTTL(url: string): CacheTTL {
  const path = url.replace(/^https?:\/\/[^/]+/, '');
  for (const { pattern, ttl } of TTL_BY_ENDPOINT) {
    if (pattern.test(path)) return ttl;
  }
  return DEFAULT_TTL;
}

function logCacheEvent(event: 'hit' | 'miss' | 'dedupe' | 'invalidate', url: string) {
  if (!isDev) return;
  // eslint-disable-next-line no-console
  console.debug(`[api-cache] ${event.toUpperCase()} ${url}`);
}

export function invalidateCache(pattern?: string | RegExp): void {
  if (!pattern) {
    cache.clear();
    logCacheEvent('invalidate', '*');
    return;
  }
  const matcher = typeof pattern === 'string' ? new RegExp(pattern) : pattern;
  for (const key of Array.from(cache.keys())) {
    if (matcher.test(key)) {
      cache.delete(key);
      logCacheEvent('invalidate', key);
    }
  }
}

const MUTATION_INVALIDATION: Array<{ method: string; pattern: RegExp; invalidate: RegExp }> = [
  { method: 'POST', pattern: /^\/pets/, invalidate: /^\/pets/ },
  { method: 'PUT', pattern: /^\/pets/, invalidate: /^\/pets/ },
  { method: 'PATCH', pattern: /^\/pets/, invalidate: /^\/pets/ },
  { method: 'DELETE', pattern: /^\/pets/, invalidate: /^\/pets/ },
  { method: 'POST', pattern: /^\/applications/, invalidate: /^\/applications/ },
  { method: 'PUT', pattern: /^\/applications/, invalidate: /^\/applications/ },
  { method: 'PATCH', pattern: /^\/applications/, invalidate: /^\/applications/ },
  { method: 'DELETE', pattern: /^\/applications/, invalidate: /^\/applications/ },
  { method: 'POST', pattern: /^\/users/, invalidate: /^\/users/ },
  { method: 'PUT', pattern: /^\/users/, invalidate: /^\/users/ },
  { method: 'PATCH', pattern: /^\/users/, invalidate: /^\/users/ },
  { method: 'DELETE', pattern: /^\/users/, invalidate: /^\/users/ },
];

function invalidateForMutation(method: string, url: string): void {
  const path = url.replace(/^https?:\/\/[^/]+/, '');
  for (const rule of MUTATION_INVALIDATION) {
    if (rule.method === method && rule.pattern.test(path)) {
      invalidateCache(rule.invalidate);
    }
  }
}

export async function apiFetch<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();

  if (method !== 'GET') {
    const response = await fetch(url, init);
    invalidateForMutation(method, url);
    if (!response.ok) {
      throw new Error(`API request failed: ${response.status} ${response.statusText}`);
    }
    return (await response.json()) as T;
  }

  const now = Date.now();
  const cached = cache.get(url);
  if (cached && cached.expiresAt > now) {
    logCacheEvent('hit', url);
    return cached.data as T;
  }
  if (cached) {
    cache.delete(url);
  }

  const pending = inFlight.get(url);
  if (pending) {
    logCacheEvent('dedupe', url);
    return pending as Promise<T>;
  }

  logCacheEvent('miss', url);
  const request = fetch(url, init)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
      }
      const data = (await response.json()) as T;
      cache.set(url, { data, expiresAt: Date.now() + resolveTTL(url) });
      return data;
    })
    .finally(() => {
      inFlight.delete(url);
    });

  inFlight.set(url, request);
  return request;
}

export default apiFetch;
