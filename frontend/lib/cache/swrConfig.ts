import { useEffect, useRef } from 'react';
import { useSWRConfig } from 'swr';

/**
 * Cache key prefixes that are scoped to the currently authenticated user.
 * Any key starting with one of these prefixes must be invalidated when the
 * active account changes so stale data from the previous session cannot
 * bleed into the new one.
 */
export const USER_SCOPED_CACHE_PREFIXES = [
  'user:',
  'account:',
  'wallet:',
  'transactions:',
  'balances:',
  'portfolio:',
  'notifications:',
  'settings:',
] as const;

/**
 * Returns true when the given SWR cache key belongs to a user-scoped entry.
 */
export function isUserScopedKey(key: unknown): boolean {
  if (typeof key !== 'string') {
    return false;
  }
  return USER_SCOPED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Invalidate every user-scoped SWR cache entry. When `userId` is provided,
 * entries explicitly tagged with a different user id are also removed.
 */
export function invalidateUserScopedCache(
  mutate: ReturnType<typeof useSWRConfig>['mutate'],
  userId?: string | null,
): void {
  void mutate(
    (key) => {
      if (isUserScopedKey(key)) {
        return true;
      }
      if (userId && typeof key === 'string' && key.includes(`:${userId}:`)) {
        return true;
      }
      return false;
    },
    undefined,
    { revalidate: false },
  );
}

/**
 * Watches the active account id and flushes all user-scoped SWR cache entries
 * whenever the account changes. This prevents stale route data from rendering
 * under the newly selected account.
 */
export function useAccountSwitchCacheIsolation(
  accountId: string | null | undefined,
): void {
  const { mutate } = useSWRConfig();
  const previousAccountId = useRef<string | null | undefined>(accountId);

  useEffect(() => {
    if (previousAccountId.current === accountId) {
      return;
    }
    previousAccountId.current = accountId;
    invalidateUserScopedCache(mutate, accountId);
  }, [accountId, mutate]);
}
