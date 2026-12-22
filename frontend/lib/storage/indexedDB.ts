// User-partitioned IndexedDB storage for per-account cached data.
// Every record is scoped by userId so account switches cannot bleed data
// between sessions, and a switch can flush only the previous user's records.

const DB_NAME = 'handsoff-cache';
const DB_VERSION = 1;
const STORE_NAME = 'userCache';

interface UserCacheRecord {
  key: string;
  userId: string;
  value: unknown;
  updatedAt: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('byUserId', 'userId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function scopedKey(userId: string, key: string): string {
  return `${userId}:${key}`;
}

export async function setUserCache<T>(
  userId: string,
  key: string,
  value: T
): Promise<void> {
  if (!isBrowser() || !userId) return;
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const record: UserCacheRecord = {
      key: scopedKey(userId, key),
      userId,
      value,
      updatedAt: Date.now(),
    };
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getUserCache<T>(
  userId: string,
  key: string
): Promise<T | undefined> {
  if (!isBrowser() || !userId) return undefined;
  const db = await openDB();
  const result = await new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(scopedKey(userId, key));
    request.onsuccess = () => {
      const record = request.result as UserCacheRecord | undefined;
      // Guard against any record that does not belong to this user.
      resolve(record && record.userId === userId ? (record.value as T) : undefined);
    };
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}

/**
 * Remove all cached records belonging to a single user. Called on account
 * switch so the previous session's data cannot render under the new account.
 */
export async function clearUserCache(userId: string): Promise<void> {
  if (!isBrowser() || !userId) return;
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('byUserId');
    const request = index.openCursor(IDBKeyRange.only(userId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/**
 * Flush every user's cached records. Used when the previous account ID is
 * unknown (e.g. logout) to guarantee no stale data survives the switch.
 */
export async function clearAllUserCache(): Promise<void> {
  if (!isBrowser()) return;
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
