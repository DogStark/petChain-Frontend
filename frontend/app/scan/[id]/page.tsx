'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

interface Allergy {
  id: string;
  allergen: string;
  reaction: string;
  severity: 'mild' | 'moderate' | 'severe' | 'critical';
}

interface Pet {
  id: string;
  name: string;
  species: string;
  allergies?: Allergy[];
}

const CRITICAL_SEVERITIES = new Set(['severe', 'critical']);

export default function ScanPage() {
  const params = useParams();
  const id = params?.id as string | undefined;
  const [pet, setPet] = useState<Pet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/pets/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load pet');
        return res.json();
      })
      .then((data: Pet) => {
        if (!cancelled) setPet(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const criticalAllergies =
    pet?.allergies?.filter((a) => CRITICAL_SEVERITIES.has(a.severity)) ?? [];

  return (
    <main className="min-h-screen bg-white p-4">
      {criticalAllergies.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-4 rounded-lg border-4 border-red-800 bg-red-600 p-4 text-white"
        >
          <p className="text-2xl font-extrabold uppercase tracking-wide">
            ⚠ Critical Allergy Alert
          </p>
          <ul className="mt-2 space-y-1 text-xl font-bold">
            {criticalAllergies.map((allergy) => (
              <li key={allergy.id}>
                {allergy.allergen} — {allergy.reaction}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading && <p className="text-lg">Loading pet information…</p>}

      {error && (
        <p role="alert" className="text-lg text-red-700">
          {error}
        </p>
      )}

      {pet && (
        <section>
          <h1 className="text-3xl font-bold">{pet.name}</h1>
          <p className="text-lg text-gray-700">{pet.species}</p>
        </section>
      )}
    </main>
  );
}
