'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DB_NAME = 'medrecords-offline-sync';
const STORE_NAME = 'pending-submissions';
const SYNC_TAG = 'medical-record-sync';

interface QueuedSubmission {
  id: string;
  url: string;
  method: 'POST' | 'PATCH';
  body: string;
  headers: Record<string, string>;
  createdAt: number;
  recordId?: string;
  baseUpdatedAt?: string;
}

interface MedicalRecordFormProps {
  recordId?: string;
  initialData?: Record<string, unknown>;
  onSaved?: (record: Record<string, unknown>) => void;
}

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function enqueueSubmission(item: QueuedSubmission): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function requestBackgroundSync(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }).sync;
    if (syncManager) {
      await syncManager.register(SYNC_TAG);
    }
  } catch {
    // Background Sync unsupported or denied; the online listener will retry.
  }
}

export default function MedicalRecordForm({
  recordId,
  initialData,
  onSaved,
}: MedicalRecordFormProps) {
  const [formData, setFormData] = useState<Record<string, unknown>>(initialData ?? {});
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'offline' | 'conflict' | 'error'>('idle');
  const [message, setMessage] = useState<string>('');
  const pendingRef = useRef<QueuedSubmission | null>(null);

  const method: 'POST' | 'PATCH' = recordId ? 'PATCH' : 'POST';
  const url = recordId ? `/api/medical-records/${recordId}` : '/api/medical-records';

  const flushPending = useCallback(async () => {
    const pending = pendingRef.current;
    if (!pending || typeof navigator === 'undefined' || !navigator.onLine) return;
    try {
      const response = await fetch(pending.url, {
        method: pending.method,
        headers: pending.headers,
        body: pending.body,
      });
      if (response.status === 409) {
        setStatus('conflict');
        setMessage('This record was modified on the server while you were offline. Please review and resolve the conflict.');
        return;
      }
      if (!response.ok) throw new Error(`Sync failed with status ${response.status}`);
      const saved = await response.json().catch(() => ({}));
      pendingRef.current = null;
      setStatus('saved');
      setMessage('Synced successfully.');
      onSaved?.(saved);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Medical record synced', {
          body: 'Your offline medical record submission has been saved.',
        });
      }
    } catch {
      setStatus('offline');
      setMessage('Saved offline — will sync when connected');
    }
  }, [onSaved]);

  useEffect(() => {
    const handleOnline = () => {
      void flushPending();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [flushPending]);

  const handleChange = (field: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('saving');
    setMessage('');

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (recordId && typeof formData.updatedAt === 'string') {
      headers['If-Unmodified-Since'] = formData.updatedAt;
    }
    const body = JSON.stringify(formData);

    const queueItem: QueuedSubmission = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      url,
      method,
      body,
      headers,
      createdAt: Date.now(),
      recordId,
      baseUpdatedAt: typeof formData.updatedAt === 'string' ? formData.updatedAt : undefined,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueSubmission(queueItem);
      pendingRef.current = queueItem;
      await requestBackgroundSync();
      setStatus('offline');
      setMessage('Saved offline — will sync when connected');
      return;
    }

    try {
      const response = await fetch(url, { method, headers, body });
      if (response.status === 409) {
        setStatus('conflict');
        setMessage('This record was modified on the server. Please review and resolve the conflict.');
        return;
      }
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      const saved = await response.json().catch(() => ({}));
      setStatus('saved');
      setMessage('Saved successfully.');
      onSaved?.(saved);
    } catch {
      await enqueueSubmission(queueItem);
      pendingRef.current = queueItem;
      await requestBackgroundSync();
      setStatus('offline');
      setMessage('Saved offline — will sync when connected');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="diagnosis" className="block text-sm font-medium">
          Diagnosis
        </label>
        <textarea
          id="diagnosis"
          name="diagnosis"
          value={String(formData.diagnosis ?? '')}
          onChange={(e) => handleChange('diagnosis', e.target.value)}
          className="mt-1 w-full rounded border p-2"
          rows={4}
        />
      </div>

      <div>
        <label htmlFor="notes" className="block text-sm font-medium">
          Notes
        </label>
        <textarea
          id="notes"
          name="notes"
          value={String(formData.notes ?? '')}
          onChange={(e) => handleChange('notes', e.target.value)}
          className="mt-1 w-full rounded border p-2"
          rows={3}
        />
      </div>

      {message && (
        <p
          role="status"
          className={
            status === 'conflict'
              ? 'text-sm text-red-600'
              : status === 'offline'
                ? 'text-sm text-amber-600'
                : 'text-sm text-green-600'
          }
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={status === 'saving'}
        className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
      >
        {status === 'saving' ? 'Saving…' : 'Save Record'}
      </button>
    </form>
  );
}
