'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSWRConfig } from 'swr';
import { useQueryClient } from '@tanstack/react-query';

export interface AuthUser {
  id: string;
  address?: string;
  email?: string;
  name?: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
  switchAccount: (user: AuthUser) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const USER_SCOPED_SWR_PREFIXES = ['user', 'wallet', 'transactions', 'balances', 'portfolio', 'notifications'];
const USER_SCOPED_QUERY_PREFIXES = ['user', 'wallet', 'transactions', 'balances', 'portfolio', 'notifications'];
const IDB_NAME = 'handsoff-user-cache';
const IDB_STORE = 'records';

function isUserScopedKey(key: unknown, prefixes: string[]): boolean {
  const normalized = Array.isArray(key) ? key.join('/') : String(key ?? '');
  const lower = normalized.toLowerCase();
  return prefixes.some((prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`));
}

async function clearUserScopedIndexedDB(userId: string | null): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.open(IDB_NAME);
    request.onerror = () => resolve();
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const cursorRequest = store.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        const value = cursor.value as { userId?: string } | undefined;
        if (!userId || value?.userId === userId) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    };
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { cache, mutate } = useSWRConfig();
  const queryClient = useQueryClient();
  const previousUserIdRef = useRef<string | null>(null);

  const invalidateUserScopedCaches = useCallback(
    async (previousUserId: string | null) => {
      // SWR: drop all user-scoped keys so stale data cannot render under the new account.
      if (cache && typeof (cache as Map<string, unknown>).keys === 'function') {
        const keys = Array.from((cache as Map<string, unknown>).keys());
        keys.forEach((key) => {
          if (isUserScopedKey(key, USER_SCOPED_SWR_PREFIXES)) {
            void mutate(key, undefined, { revalidate: false });
          }
        });
      }

      // React Query: remove user-scoped queries and cancel in-flight fetches.
      await queryClient.cancelQueries();
      queryClient.removeQueries({
        predicate: (query) => isUserScopedKey(query.queryKey, USER_SCOPED_QUERY_PREFIXES),
      });

      // IndexedDB: entries are partitioned by userId; clear the previous user's records.
      await clearUserScopedIndexedDB(previousUserId);
    },
    [cache, mutate, queryClient]
  );

  useEffect(() => {
    setIsLoading(false);
  }, []);

  const applyUser = useCallback(
    async (nextUser: AuthUser | null) => {
      const previousUserId = previousUserIdRef.current;
      if (previousUserId !== (nextUser?.id ?? null)) {
        await invalidateUserScopedCaches(previousUserId);
      }
      previousUserIdRef.current = nextUser?.id ?? null;
      setUser(nextUser);
    },
    [invalidateUserScopedCaches]
  );

  const login = useCallback(
    async (nextUser: AuthUser) => {
      await applyUser(nextUser);
    },
    [applyUser]
  );

  const logout = useCallback(async () => {
    await applyUser(null);
  }, [applyUser]);

  const switchAccount = useCallback(
    async (nextUser: AuthUser) => {
      await applyUser(nextUser);
    },
    [applyUser]
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, isLoading, login, logout, switchAccount }),
    [user, isLoading, login, logout, switchAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
