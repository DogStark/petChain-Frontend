/**
 * Offline background sync for medical record submissions.
 *
 * Failed POST/PATCH requests made while offline are queued in IndexedDB and
 * replayed by the service worker via the Background Sync API once connectivity
 * is restored. Conflicts (record modified on the server while offline) are
 * flagged for manual resolution.
 */

export const OFFLINE_SYNC_DB = 'medrec-offline-sync';
export const OFFLINE_SYNC_STORE = 'pending-requests';
export const OFFLINE_SYNC_TAG = 'medrec-sync';
export const OFFLINE_SAVED_MESSAGE = 'Saved offline — will sync when connected';
export const OFFLINE_SYNC_NOTIFICATION_TITLE = 'Medical record synced';

export type OfflineSyncMethod = 'POST' | 'PATCH';

export interface QueuedRequest {
  id: string;
  url: string;
  method: OfflineSyncMethod;
  headers: Record<string, string>;
  body: string;
  createdAt: number;
  attempts: number;
  conflict?: boolean;
  conflictReason?: string;
}

export interface SyncResult {
  synced: number;
  conflicts: QueuedRequest[];
  failed: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_SYNC_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_SYNC_STORE)) {
        db.createObjectStore(OFFLINE_SYNC_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(OFFLINE_SYNC_STORE, mode);
      const store = tx.objectStore(OFFLINE_SYNC_STORE);
      const request = fn(store);
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export async function queueRequest(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<QueuedRequest> {
  const method = (init.method || 'GET').toUpperCase();
  if (method !== 'POST' && method !== 'PATCH') {
    throw new Error(`Only POST/PATCH requests can be queued (got ${method})`);
  }

  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((value, key) => {
    headers[key] = value;
  });

  const body =
    typeof init.body === 'string'
      ? init.body
      : init.body != null
        ? JSON.stringify(init.body)
        : '';

  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

  const entry: QueuedRequest = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    url,
    method: method as OfflineSyncMethod,
    headers,
    body,
    createdAt: Date.now(),
    attempts: 0,
  };

  await withStore('readwrite', (store) => store.put(entry));
  await registerBackgroundSync();
  return entry;
}

export async function getQueuedRequests(): Promise<QueuedRequest[]> {
  if (!isBrowser()) return [];
  const result = await withStore<QueuedRequest[]>('readonly', (store) => store.getAll());
  return result ?? [];
}

export async function removeQueuedRequest(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id));
}

export async function markConflict(id: string, reason: string): Promise<void> {
  const existing = await withStore<QueuedRequest | undefined>('readonly', (store) => store.get(id));
  if (!existing) return;
  const updated: QueuedRequest = { ...existing, conflict: true, conflictReason: reason };
  await withStore('readwrite', (store) => store.put(updated));
}

export async function registerBackgroundSync(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & {
      sync?: { register(tag: string): Promise<void> };
    }).sync;
    if (syncManager) {
      await syncManager.register(OFFLINE_SYNC_TAG);
    }
  } catch {
    // Background Sync unsupported or registration failed; replay will still
    // be attempted on the next online event.
  }
}

export async function replayQueue(): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, conflicts: [], failed: 0 };
  if (!isBrowser() || isOffline()) return result;

  const queued = await getQueuedRequests();
  for (const entry of queued) {
    if (entry.conflict) {
      result.conflicts.push(entry);
      continue;
    }
    try {
      const response = await fetch(entry.url, {
        method: entry.method,
        headers: entry.headers,
        body: entry.body,
      });

      if (response.status === 409 || response.status === 412) {
        await markConflict(entry.id, `Server returned ${response.status}`);
        result.conflicts.push({ ...entry, conflict: true, conflictReason: `Server returned ${response.status}` });
        continue;
      }

      if (response.ok) {
        await removeQueuedRequest(entry.id);
        result.synced += 1;
      } else {
        result.failed += 1;
      }
    } catch {
      result.failed += 1;
    }
  }

  if (result.synced > 0) {
    notifySyncComplete(result.synced);
  }

  return result;
}

export function notifySyncComplete(count: number): void {
  if (typeof window === 'undefined') return;
  const body = `${count} offline medical record submission${count === 1 ? '' : 's'} synced.`;

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(OFFLINE_SYNC_NOTIFICATION_TITLE, { body });
      return;
    } catch {
      // Fall through to in-app event.
    }
  }

  window.dispatchEvent(
    new CustomEvent('offline-sync:complete', { detail: { count, message: body } }),
  );
}

export function notifyOfflineSaved(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('offline-sync:queued', { detail: { message: OFFLINE_SAVED_MESSAGE } }),
  );
}

/**
 * Wraps a fetch call for medical record submissions. When offline (or when the
 * network request fails), the POST/PATCH is queued in IndexedDB and the user is
 * informed that it will sync when connected.
 */
export async function submitWithOfflineSync(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response | null> {
  const method = (init.method || 'GET').toUpperCase();
  const canQueue = method === 'POST' || method === 'PATCH';

  if (canQueue && isOffline()) {
    await queueRequest(input, init);
    notifyOfflineSaved();
    return null;
  }

  try {
    return await fetch(input, init);
  } catch (error) {
    if (canQueue) {
      await queueRequest(input, init);
      notifyOfflineSaved();
      return null;
    }
    throw error;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void replayQueue();
  });
}
