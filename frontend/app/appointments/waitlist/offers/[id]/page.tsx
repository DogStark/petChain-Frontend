'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

const OFFER_TTL_MS = 30 * 60 * 1000;

interface WaitlistOffer {
  id: string;
  appointmentId: string;
  slotStart: string;
  slotEnd: string;
  providerName?: string;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export default function WaitlistOfferPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const offerId = params?.id;

  const [offer, setOffer] = useState<WaitlistOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'accept' | 'decline' | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!offerId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/appointments/waitlist/offers/${offerId}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load this waitlist offer.');
        return (await res.json()) as WaitlistOffer;
      })
      .then((data) => {
        if (!cancelled) setOffer(data);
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
  }, [offerId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const expiresAtMs = useMemo(() => {
    if (!offer) return 0;
    const parsed = new Date(offer.expiresAt).getTime();
    if (!Number.isNaN(parsed)) return parsed;
    return new Date(offer.slotStart).getTime() + OFFER_TTL_MS;
  }, [offer]);

  const remainingMs = Math.max(0, expiresAtMs - now);
  const isExpired = offer ? offer.status === 'expired' || remainingMs <= 0 : false;
  const isPending = offer?.status === 'pending' && !isExpired;

  const handleAction = useCallback(
    async (action: 'accept' | 'decline') => {
      if (!offerId || submitting) return;
      setSubmitting(action);
      setError(null);
      try {
        const res = await fetch(`/api/appointments/waitlist/offers/${offerId}/${action}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.message ?? `Unable to ${action} this offer.`);
        }
        const updated = (await res.json().catch(() => null)) as WaitlistOffer | null;
        if (updated) {
          setOffer(updated);
        } else {
          setOffer((prev) =>
            prev ? { ...prev, status: action === 'accept' ? 'accepted' : 'declined' } : prev,
          );
        }
        if (action === 'accept') {
          router.push(`/appointments/${offer?.appointmentId ?? ''}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        setSubmitting(null);
      }
    },
    [offerId, offer?.appointmentId, router, submitting],
  );

  if (loading) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p className="text-sm text-gray-500">Loading your waitlist offer…</p>
      </main>
    );
  }

  if (error && !offer) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      </main>
    );
  }

  if (!offer) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p className="text-sm text-gray-500">This waitlist offer could not be found.</p>
      </main>
    );
  }

  const slotStart = new Date(offer.slotStart);
  const slotEnd = new Date(offer.slotEnd);

  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-xl font-semibold">Appointment slot offered</h1>
      <p className="mt-2 text-sm text-gray-600">
        A slot has opened up and is being held for you. Accept to book it, or decline to pass it to
        the next person on the waitlist.
      </p>

      <section className="mt-4 rounded-lg border p-4">
        <p className="text-sm font-medium">
          {slotStart.toLocaleString()} – {slotEnd.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
        {offer.providerName ? (
          <p className="mt-1 text-sm text-gray-600">with {offer.providerName}</p>
        ) : null}
      </section>

      {isPending ? (
        <p className="mt-4 text-sm" aria-live="polite">
          Offer expires in <span className="font-semibold">{formatRemaining(remainingMs)}</span>
        </p>
      ) : null}

      {offer.status === 'accepted' ? (
        <p className="mt-4 text-sm text-green-700">
          You accepted this offer. The appointment has been booked and you were removed from the
          waitlist.
        </p>
      ) : null}

      {offer.status === 'declined' ? (
        <p className="mt-4 text-sm text-gray-700">
          You declined this offer. The slot has been released to the next person on the waitlist.
        </p>
      ) : null}

      {isExpired && offer.status !== 'accepted' && offer.status !== 'declined' ? (
        <p className="mt-4 text-sm text-amber-700">
          This offer has expired. The slot has been released to the next person on the waitlist.
        </p>
      ) : null}

      {error ? (
        <p className="mt-4 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      {isPending ? (
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => handleAction('accept')}
            disabled={submitting !== null}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {submitting === 'accept' ? 'Booking…' : 'Accept'}
          </button>
          <button
            type="button"
            onClick={() => handleAction('decline')}
            disabled={submitting !== null}
            className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {submitting === 'decline' ? 'Declining…' : 'Decline'}
          </button>
        </div>
      ) : null}
    </main>
  );
}
