import { QueryClient } from '@tanstack/react-query';

/**
 * Cache key prefixes that are scoped to the currently authenticated user.
 * Any query whose key starts with one of these prefixes must be invalidated
 * when the active account changes so stale data never renders under the
 * newly selected account.
 */
export const USER_SCOPED_QUERY_PREFIXES = [
  'user',
  'wallet',
  'transactions',
  'balances',
  'portfolio',
  'notifications',
  'settings',
] as const;

/**
 * Returns true when the given React Query key belongs to a user-scoped cache
 * entry and therefore must be flushed on account switch.
 */
export function isUserScopedQueryKey(queryKey: readonly unknown[]): boolean {
  if (queryKey.length === 0) return false;
  const [first] = queryKey;
  if (typeof first !== 'string') return false;
  return (USER_SCOPED_QUERY_PREFIXES as readonly string[]).includes(first);
}

/**
 * Invalidate every user-scoped query in the provided QueryClient. This is
 * called on account switch before the new account context is loaded so that
 * cached data from the previous session cannot bleed into the new one.
 */
export function invalidateUserScopedQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({
    predicate: (query) => isUserScopedQueryKey(query.queryKey),
  });
}

/**
 * Remove (not just invalidate) every user-scoped query so that stale data is
 * not rendered even momentarily while the new account context loads.
 */
export function clearUserScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => isUserScopedQueryKey(query.queryKey),
  });
}

/**
 * Full account-switch cache isolation: flush all user-scoped React Query
 * entries and reset the cache so the next account starts from a clean slate.
 */
export function isolateCacheOnAccountSwitch(queryClient: QueryClient): void {
  clearUserScopedQueries(queryClient);
  queryClient.getQueryCache().clear();
  queryClient.getMutationCache().clear();
}

/**
 * Shared QueryClient instance used across Next.js routes. Account-switch
 * isolation is applied to this instance via isolateCacheOnAccountSwitch.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});
