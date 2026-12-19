// Service worker for offline support and background sync of medical record submissions.

const CACHE_NAME = 'medical-records-v1';
const SYNC_QUEUE_DB = 'offline-sync-queue';
const SYNC_QUEUE_STORE = 'requests';
const SYNC_TAG = 'medical-record-sync';

// --- IndexedDB helpers for the offline request queue ---

function openQueueDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SYNC_QUEUE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SYNC_QUEUE_STORE)) {
        db.createObjectStore(SYNC_QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getQueuedRequests() {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readonly');
    const store = tx.objectStore(SYNC_QUEUE_STORE);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function deleteQueuedRequest(id) {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(SYNC_QUEUE_STORE);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function markConflict(id, serverResponse) {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(SYNC_QUEUE_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const entry = getReq.result;
      if (!entry) {
        resolve();
        return;
      }
      entry.conflict = true;
      entry.conflictDetail = serverResponse;
      const putReq = store.put(entry);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

// --- Replay logic ---

async function replayQueue() {
  const queued = await getQueuedRequests();
  let syncedCount = 0;
  let conflictCount = 0;

  for (const entry of queued) {
    if (entry.conflict) {
      // Already flagged for manual resolution; skip replay.
      continue;
    }
    try {
      const response = await fetch(entry.url, {
        method: entry.method,
        headers: entry.headers,
        body: entry.body,
      });

      if (response.status === 409) {
        // Server record was modified while offline — flag for manual resolution.
        const detail = await response.text().catch(() => '');
        await markConflict(entry.id, detail);
        conflictCount += 1;
        continue;
      }

      if (response.ok) {
        await deleteQueuedRequest(entry.id);
        syncedCount += 1;
      }
      // Other non-ok responses are left queued for a later retry.
    } catch (err) {
      // Network still unavailable; leave queued and stop this pass.
      break;
    }
  }

  return { syncedCount, conflictCount };
}

async function notifySyncResult({ syncedCount, conflictCount }) {
  if (syncedCount === 0 && conflictCount === 0) return;
  if (!self.registration || !self.registration.showNotification) return;

  let body;
  if (conflictCount > 0) {
    body = `${syncedCount} submission(s) synced. ${conflictCount} conflict(s) need manual resolution.`;
  } else {
    body = `${syncedCount} offline submission(s) synced successfully.`;
  }

  await self.registration.showNotification('Medical records sync complete', {
    body,
    tag: 'medical-record-sync',
  });
}

// --- Lifecycle ---

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// --- Background Sync ---

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(
      replayQueue().then((result) => notifySyncResult(result))
    );
  }
});

// --- Fetch handling: queue failed POST/PATCH when offline ---

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const method = request.method.toUpperCase();

  if (method !== 'POST' && method !== 'PATCH') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        return await fetch(request.clone());
      } catch (err) {
        // Offline or network failure: queue the request for background sync.
        const body = await request.clone().text();
        const headers = {};
        request.headers.forEach((value, key) => {
          headers[key] = value;
        });

        const db = await openQueueDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
          const store = tx.objectStore(SYNC_QUEUE_STORE);
          store.add({
            url: request.url,
            method,
            headers,
            body,
            createdAt: Date.now(),
            conflict: false,
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });

        if (self.registration && self.registration.sync) {
          try {
            await self.registration.sync.register(SYNC_TAG);
          } catch (syncErr) {
            // Background Sync unsupported; queue remains for manual retry.
          }
        }

        return new Response(
          JSON.stringify({
            queued: true,
            message: 'Saved offline — will sync when connected',
          }),
          {
            status: 202,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
    })()
  );
});
