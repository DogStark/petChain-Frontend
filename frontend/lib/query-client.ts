import { QueryClient, type QueryClientConfig } from '@tanstack/react-query';

/**
 * Per-endpoint-type cache TTLs (in milliseconds).
 * Endpoint types are matched by URL prefix so that all queries hitting the
 * same resource family share a consistent freshness window.
 */
export const CACHE_TTL_BY_ENDPOINT: Record<string, number> = {
  '/api/pets': 5 * 60 * 1000, // 5 minutes - pet listings change infrequently
  '/api/users': 5 * 60 * 1000, // 5 minutes - user profiles
  '/api/applications': 30 * 1000, // 30 seconds - application status is more volatile
  '/api/notifications': 15 * 1000, // 15 seconds - notifications should feel fresh
  '/api/auth': 60 * 1000, // 1 minute - session/auth checks
};

const DEFAULT_STALE_TIME = 60 * 1000; // 1 minute fallback

/**
 * Resolve the staleTime (TTL) for a given query key/URL.
 * Falls back to the default TTL when no endpoint prefix matches.
 */
export function getStaleTimeForUrl(url: string): number {
  for (const [prefix, ttl] of Object.entries(CACHE_TTL_BY_ENDPOINT)) {
    if (url.startsWith(prefix)) {
      return ttl;
    }
  }
  return DEFAULT_STALE_TIME;
}

/**
 * Cache invalidation triggers for mutations.
 * Maps a mutation resource to the query key prefixes that must be invalidated
 * after the mutation succeeds.
 */
export const INVALIDATION_TRIGGERS: Record<string, string[]> = {
  'pet:create': ['/api/pets'],
  'pet:update': ['/api/pets'],
  'pet:delete': ['/api/pets'],
  'application:create': ['/api/applications', '/api/pets'],
  'application:update': ['/api/applications'],
  'application:delete': ['/api/applications'],
  'user:update': ['/api/users', '/api/auth'],
  'notification:read': ['/api/notifications'],
};

/**
 * Invalidate all cached queries affected by a given mutation.
 */
export function invalidateForMutation(
  queryClient: QueryClient,
  mutationType: string,
): Promise<void> {
  const prefixes = INVALIDATION_TRIGGERS[mutationType] ?? [];
  return Promise.all(
    prefixes.map((prefix) =>
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey[0];
          return typeof key === 'string' && key.startsWith(prefix);
        },
      }),
    ),
  ).then(() => undefined);
}

/**
 * Development-only cache hit/miss instrumentation.
 * Logs cache hits vs misses to the console so developers can verify
 * deduplication and caching behavior while working locally.
 */
function attachDevCacheLogging(queryClient: QueryClient): void {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }

  const cache = queryClient.getQueryCache();

  cache.subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'success') {
      const key = event.query.queryKey[0];
      const label = typeof key === 'string' ? key : JSON.stringify(key);
      const fromCache = event.action.dataUpdatedAt > 0 && !event.query.isFetching;
      // eslint-disable-next-line no-console
      console.debug(
        `[query-cache] ${fromCache ? 'HIT' : 'MISS'} ${label}`,
      );
    }
  });
}

/**
 * Shared QueryClient configured with request deduplication and per-endpoint
 * caching. React Query deduplicates concurrent requests to the same query key
 * by default (staleTime > 0 prevents immediate refetches), and the custom
 * staleTime function applies endpoint-specific TTLs.
 */
export function createQueryClient(
  config?: QueryClientConfig,
): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: (query) => {
          const key = query.queryKey[0];
          return typeof key === 'string'
            ? getStaleTimeForUrl(key)
            : DEFAULT_STALE_TIME;
        },
        gcTime: 10 * 60 * 1000, // 10 minutes - keep unused cache entries around
        refetchOnWindowFocus: false,
        retry: 1,
      },
      mutations: {
        retry: 0,
      },
    },
    ...config,
  });

  attachDevCacheLogging(queryClient);

  return queryClient;
}

/**
 * Default singleton QueryClient for the app.
 */
export const queryClient = createQueryClient();
