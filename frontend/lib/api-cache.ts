/**
 * Shared API request deduplication and caching layer.
 *
 * - Deduplicates concurrent requests to the same URL into a single fetch.
 * - Caches responses with per-endpoint TTLs.
 * - Exposes invalidation helpers for mutations.
 * - Logs cache hits/misses in development.
 */

export type CacheTTL = number;

export interface CacheOptions {
  /** Time-to-live in milliseconds. Defaults to the TTL resolved from the URL. */
  ttl?: CacheTTL;
  /** Force a network request, bypassing any cached value. */
  force?: boolean;
  /** Custom fetch implementation (defaults to global fetch). */
  fetcher?: typeof fetch;
}

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const DEFAULT_TTL = 30_000;

/** Per-endpoint-type TTLs (ms). Matched in order against the request URL. */
const TTL_RULES: Array<{ pattern: RegExp; ttl: CacheTTL }> = [
  // Static / rarely changing reference data
  { pattern: /\/(breeds|species|categories|tags)(\/|\?|$)/i, ttl: 5 * 60_000 },
  // List endpoints
  { pattern: /\/(pets|listings|search)(\/|\?|$)/i, ttl: 60_000 },
  // Detail endpoints
  { pattern: /\/(pets|listings)\/[^/?]+/i, ttl: 30_000 },
  // User-specific data
  { pattern: /\/(me|profile|account|favorites)(\/|\?|$)/i, ttl: 15_000 },
];

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

const isDev = process.env.NODE_ENV !== 'production';

function resolveTTL(url: string): CacheTTL {
  for (const rule of TTL_RULES) {
    if (rule.pattern.test(url)) {
      return rule.ttl;
    }
  }
  return DEFAULT_TTL;
}

function logDev(message: string): void {
  if (isDev) {
    // eslint-disable-next-line no-console
    console.debug(`[api-cache] ${message}`);
  }
}

/**
 * Fetch a URL with deduplication and caching.
 * Concurrent calls for the same URL share a single in-flight request.
 */
export async function cachedFetch<T = unknown>(
  url: string,
  options: CacheOptions = {},
): Promise<T> {
  const { force = false, fetcher = fetch } = options;
  const ttl = options.ttl ?? resolveTTL(url);
  const now = Date.now();

  if (!force) {
    const entry = cache.get(url);
    if (entry && entry.expiresAt > now) {
      logDev(`HIT  ${url}`);
      return entry.data as T;
    }
    if (entry) {
      cache.delete(url);
    }
  }

  const pending = inFlight.get(url);
  if (pending && !force) {
    logDev(`DEDUPE ${url}`);
    return pending as Promise<T>;
  }

  logDev(`MISS ${url}`);

  const request = (async () => {
    try {
      const response = await fetcher(url);
      if (!response.ok) {
        throw new Error(`Request failed (${response.status}) for ${url}`);
      }
      const data = await response.json();
      cache.set(url, { data, expiresAt: Date.now() + ttl });
      return data;
    } finally {
      inFlight.delete(url);
    }
  })();

  inFlight.set(url, request);
  return request as Promise<T>;
}

/**
 * Invalidate cached entries. Pass a URL to remove a single entry, or a
 * prefix/RegExp to remove all matching entries. With no argument, clears all.
 */
export function invalidateCache(target?: string | RegExp): void {
  if (!target) {
    cache.clear();
    logDev('INVALIDATE all');
    return;
  }

  if (target instanceof RegExp) {
    for (const key of cache.keys()) {
      if (target.test(key)) {
        cache.delete(key);
      }
    }
    logDev(`INVALIDATE ${target}`);
    return;
  }

  for (const key of cache.keys()) {
    if (key === target || key.startsWith(target)) {
      cache.delete(key);
    }
  }
  logDev(`INVALIDATE ${target}`);
}

/**
 * Invalidate cache entries affected by a mutation to a given resource.
 * Call after successful POST/PUT/PATCH/DELETE requests.
 */
export function invalidateForMutation(resource: string): void {
  const normalized = resource.replace(/^\/+|\/+$/g, '');
  invalidateCache(new RegExp(`/${normalized}(/|\\?|$)`, 'i'));
}

/**
 * Development tooling: inspect current cache state.
 */
export function getCacheStats(): { size: number; keys: string[] } {
  return { size: cache.size, keys: Array.from(cache.keys()) };
}
