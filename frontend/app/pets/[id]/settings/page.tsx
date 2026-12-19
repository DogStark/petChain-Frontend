'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

interface Pet {
  id: string;
  name: string;
  species?: string;
  breed?: string;
  isActive: boolean;
  deactivatedAt?: string | null;
}

interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
  details?: string;
}

export default function PetSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const petId = params?.id as string;

  const [pet, setPet] = useState<Pet | null>(null);
  const [archivedPets, setArchivedPets] = useState<Pet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDeactivateDialog, setShowDeactivateDialog] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!petId) return;
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const [petRes, archivedRes] = await Promise.all([
          fetch(`/api/pets/${petId}`),
          fetch('/api/pets?status=archived'),
        ]);

        if (!petRes.ok) throw new Error('Failed to load pet');
        const petData: Pet = await petRes.json();
        if (cancelled) return;
        setPet(petData);

        if (archivedRes.ok) {
          const archivedData: Pet[] = await archivedRes.json();
          if (!cancelled) setArchivedPets(archivedData);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load pet');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [petId]);

  async function handleDeactivate() {
    if (!pet) return;
    setProcessing(true);
    setError(null);
    try {
      const res = await fetch(`/api/pets/${pet.id}/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'deactivated_by_owner' }),
      });
      if (!res.ok) throw new Error('Failed to deactivate pet');

      const updated: Pet = await res.json();
      setPet(updated);
      setShowDeactivateDialog(false);

      // Record audit log entry for deactivation
      await fetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pet.deactivated',
          entityType: 'pet',
          entityId: pet.id,
          details: `Pet ${pet.name} deactivated`,
        }),
      }).catch(() => {
        // Audit logging failure should not block deactivation
      });

      setArchivedPets((prev) =>
        prev.some((p) => p.id === updated.id) ? prev : [...prev, updated]
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to deactivate pet');
    } finally {
      setProcessing(false);
    }
  }

  async function handleReactivate(target: Pet) {
    setProcessing(true);
    setError(null);
    try {
      const res = await fetch(`/api/pets/${target.id}/reactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new Error('Failed to reactivate pet');

      const updated: Pet = await res.json();
      setArchivedPets((prev) => prev.filter((p) => p.id !== updated.id));
      if (pet && pet.id === updated.id) {
        setPet(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reactivate pet');
    } finally {
      setProcessing(false);
    }
  }

  if (loading) {
    return (
      <div className="p-6">
        <p className="text-gray-500">Loading pet settings…</p>
      </div>
    );
  }

  if (error && !pet) {
    return (
      <div className="p-6">
        <p className="text-red-600">{error}</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Pet Settings</h1>
        {pet && (
          <p className="text-gray-600 mt-1">
            {pet.name}
            {pet.species ? ` · ${pet.species}` : ''}
            {pet.breed ? ` · ${pet.breed}` : ''}
          </p>
        )}
      </header>

      {error && (
        <div className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {pet && (
        <section className="rounded-lg border border-gray-200 p-4">
          <h2 className="text-lg font-medium">Pet Status</h2>
          <p className="text-sm text-gray-600 mt-1">
            {pet.isActive
              ? 'This pet is currently active and visible in active lists.'
              : 'This pet is archived and hidden from active lists.'}
          </p>

          {pet.isActive ? (
            <button
              type="button"
              onClick={() => setShowDeactivateDialog(true)}
              disabled={processing}
              className="mt-4 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              Deactivate Pet
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleReactivate(pet)}
              disabled={processing}
              className="mt-4 rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
            >
              Reactivate Pet
            </button>
          )}
        </section>
      )}

      <section className="rounded-lg border border-gray-200 p-4">
        <h2 className="text-lg font-medium">Archived Pets</h2>
        <p className="text-sm text-gray-600 mt-1">
          Deactivated pets are hidden from active lists but all records are retained.
        </p>

        {archivedPets.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">No archived pets.</p>
        ) : (
          <ul className="mt-4 divide-y divide-gray-200">
            {archivedPets.map((archived) => (
              <li
                key={archived.id}
                className="flex items-center justify-between py-3"
              >
                <div>
                  <p className="font-medium">{archived.name}</p>
                  <p className="text-xs text-gray-500">
                    {archived.species || 'Pet'}
                    {archived.deactivatedAt
                      ? ` · Archived ${new Date(archived.deactivatedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleReactivate(archived)}
                  disabled={processing}
                  className="rounded-md border border-green-600 px-3 py-1.5 text-sm font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
                >
                  Reactivate
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {showDeactivateDialog && pet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-dialog-title"
        >
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3
              id="deactivate-dialog-title"
              className="text-lg font-semibold"
            >
              Deactivate {pet.name}?
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              Deactivating this pet will hide it from active lists and
              dashboards. All of its records — medical history, appointments,
              and documents — will be retained and can be restored at any time
              by reactivating the pet.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeactivateDialog(false)}
                disabled={processing}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={processing}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {processing ? 'Deactivating…' : 'Deactivate Pet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
