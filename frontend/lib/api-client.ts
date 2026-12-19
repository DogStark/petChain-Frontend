/**
 * API client with offline background sync support.
 *
 * Failed POST/PATCH requests made while offline are queued in IndexedDB and
 * replayed by the service worker via the Background Sync API once connectivity
 * is restored. Conflicts (server record modified while offline) are flagged for
 * manual resolution.
 */

const DB_NAME = 'medrecord-offline-sync';
const STORE_NAME = 'pending-requests';
const SYNC_TAG = 'medrecord-sync';
const OFFLINE_MESSAGE = 'Saved offline — will sync when connected';

export interface QueuedRequest {
  id?: number;
  url: string;
  method: 'POST' | 'PATCH';
  headers: Record<string, string>;
  body: string;
  createdAt: number;
  baseUpdatedAt?: string;
  status: 'pending' | 'conflict';
}

export interface ApiClientOptions {
  baseUrl?: string;
  onOfflineQueued?: (message: string) => void;
  onConflict?: (request: QueuedRequest) => void;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function queueRequest(entry: Omit<QueuedRequest, 'id'>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).add(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function registerBackgroundSync(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & {
      sync?: { register(tag: string): Promise<void> };
    }).sync;
    if (syncManager) {
      await syncManager.register(SYNC_TAG);
    }
  } catch {
    // Background Sync unsupported; the service worker will replay on next online event.
  }
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = options.baseUrl ?? '';

  async function request<T = unknown>(
    path: string,
    init: RequestInit & { method?: string } = {},
  ): Promise<T | null> {
    const method = (init.method ?? 'GET').toUpperCase();
    const url = `${baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    const body = typeof init.body === 'string' ? init.body : '';
    const isQueueable = method === 'POST' || method === 'PATCH';

    if (isQueueable && isOffline()) {
      await queueRequest({
        url,
        method: method as 'POST' | 'PATCH',
        headers,
        body,
        createdAt: Date.now(),
        baseUpdatedAt: headers['If-Unmodified-Since'],
        status: 'pending',
      });
      await registerBackgroundSync();
      options.onOfflineQueued?.(OFFLINE_MESSAGE);
      return null;
    }

    try {
      const response = await fetch(url, { ...init, method, headers });

      if (response.status === 409 && isQueueable) {
        // Server record changed while offline — flag for manual resolution.
        const conflict: QueuedRequest = {
          url,
          method: method as 'POST' | 'PATCH',
          headers,
          body,
          createdAt: Date.now(),
          baseUpdatedAt: headers['If-Unmodified-Since'],
          status: 'conflict',
        };
        await queueRequest(conflict);
        options.onConflict?.(conflict);
        return null;
      }

      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }

      return (await response.json()) as T;
    } catch (error) {
      if (isQueueable && !isOffline()) {
        // Network failure while nominally online — queue for replay.
        await queueRequest({
          url,
          method: method as 'POST' | 'PATCH',
          headers,
          body,
          createdAt: Date.now(),
          baseUpdatedAt: headers['If-Unmodified-Since'],
          status: 'pending',
        });
        await registerBackgroundSync();
        options.onOfflineQueued?.(OFFLINE_MESSAGE);
        return null;
      }
      throw error;
    }
  }

  return { request };
}

export const apiClient = createApiClient();
