'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export interface Vet {
  id: string;
  name: string;
  specialty: string;
  languages: string[];
  acceptsNewPatients: boolean;
  distanceKm: number;
  rating: number;
  nextAvailable: string | null;
}

type SortKey = 'distance' | 'rating' | 'availability';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'distance', label: 'Distance' },
  { value: 'rating', label: 'Rating' },
  { value: 'availability', label: 'Availability' },
];

function formatSlot(iso: string | null): string {
  if (!iso) return 'No upcoming availability';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No upcoming availability';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function isAvailableThisWeek(iso: string | null): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  const endOfWeek = new Date(now);
  endOfWeek.setDate(now.getDate() + 7);
  return date >= now && date <= endOfWeek;
}

export default function VetsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [vets, setVets] = useState<Vet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const specialty = searchParams.get('specialty') ?? '';
  const language = searchParams.get('language') ?? '';
  const acceptsNewPatients = searchParams.get('acceptsNewPatients') === 'true';
  const availableThisWeek = searchParams.get('availableThisWeek') === 'true';
  const sort = (searchParams.get('sort') as SortKey) || 'distance';

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value === null || value === '') {
        params.delete(key);
      } else {
        params.set(key, value);
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/vets');
        if (!res.ok) throw new Error('Failed to load veterinarians');
        const data = (await res.json()) as Vet[];
        if (!cancelled) setVets(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load veterinarians');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const specialtyOptions = useMemo(
    () => Array.from(new Set(vets.map((v) => v.specialty).filter(Boolean))).sort(),
    [vets],
  );
  const languageOptions = useMemo(
    () => Array.from(new Set(vets.flatMap((v) => v.languages ?? []).filter(Boolean))).sort(),
    [vets],
  );

  const filteredVets = useMemo(() => {
    const result = vets.filter((vet) => {
      if (specialty && vet.specialty !== specialty) return false;
      if (language && !(vet.languages ?? []).includes(language)) return false;
      if (acceptsNewPatients && !vet.acceptsNewPatients) return false;
      if (availableThisWeek && !isAvailableThisWeek(vet.nextAvailable)) return false;
      return true;
    });

    return result.sort((a, b) => {
      if (sort === 'rating') return b.rating - a.rating;
      if (sort === 'availability') {
        const aTime = a.nextAvailable ? new Date(a.nextAvailable).getTime() : Infinity;
        const bTime = b.nextAvailable ? new Date(b.nextAvailable).getTime() : Infinity;
        return aTime - bTime;
      }
      return a.distanceKm - b.distanceKm;
    });
  }, [vets, specialty, language, acceptsNewPatients, availableThisWeek, sort]);

  const hasActiveFilters =
    Boolean(specialty) || Boolean(language) || acceptsNewPatients || availableThisWeek;

  const clearFilters = () => {
    const params = new URLSearchParams();
    if (sort && sort !== 'distance') params.set('sort', sort);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Find a Veterinarian</h1>

      <section
        aria-label="Veterinarian filters"
        className="mb-6 grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="flex flex-col gap-1 text-sm">
          <span>Specialty</span>
          <select
            value={specialty}
            onChange={(e) => updateParam('specialty', e.target.value)}
            className="rounded border px-2 py-1"
          >
            <option value="">All specialties</option>
            {specialtyOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>Language</span>
          <select
            value={language}
            onChange={(e) => updateParam('language', e.target.value)}
            className="rounded border px-2 py-1"
          >
            <option value="">Any language</option>
            {languageOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={acceptsNewPatients}
            onChange={(e) =>
              updateParam('acceptsNewPatients', e.target.checked ? 'true' : null)
            }
          />
          <span>Accepts new patients</span>
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={availableThisWeek}
            onChange={(e) =>
              updateParam('availableThisWeek', e.target.checked ? 'true' : null)
            }
          />
          <span>Available this week</span>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>Sort by</span>
          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="rounded border px-2 py-1"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      {loading && <p className="text-sm text-gray-500">Loading veterinarians…</p>}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {!loading && !error && filteredVets.length === 0 && (
        <div className="rounded-lg border p-6 text-center">
          <p className="mb-2 font-medium">No veterinarians match your search.</p>
          <p className="mb-4 text-sm text-gray-600">
            Try broadening your filters, removing the availability requirement, or searching a
            different specialty or language.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded border px-3 py-1 text-sm"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {!loading && !error && filteredVets.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {filteredVets.map((vet) => (
            <li key={vet.id} className="rounded-lg border p-4">
              <div className="mb-1 flex items-start justify-between gap-2">
                <h2 className="font-semibold">{vet.name}</h2>
                <span className="text-sm text-gray-600">★ {vet.rating.toFixed(1)}</span>
              </div>
              <p className="text-sm text-gray-600">{vet.specialty}</p>
              <p className="mt-1 text-sm text-gray-600">
                {vet.distanceKm.toFixed(1)} km away
                {vet.languages?.length ? ` · ${vet.languages.join(', ')}` : ''}
              </p>
              <p className="mt-2 text-sm">
                <span className="font-medium">Next available:</span>{' '}
                {formatSlot(vet.nextAvailable)}
              </p>
              {vet.acceptsNewPatients && (
                <p className="mt-1 text-xs text-green-700">Accepting new patients</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
