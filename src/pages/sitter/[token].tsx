import axios from 'axios';
import { Clock, PawPrint, Phone, Stethoscope, UtensilsCrossed, Users } from 'lucide-react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import React, { useEffect, useState } from 'react';

import { sitterAccessAPI, type SitterCareView } from '@/lib/api/sitterAccessAPI';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; view: SitterCareView }
  | { kind: 'error'; message: string };

/**
 * Public sitter view (#1641): read-only care information for one pet, opened
 * from a time-limited link the owner shared. No PetChain account is needed.
 */
export default function SitterAccessPage() {
  const router = useRouter();
  const { token } = router.query;
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    if (!router.isReady || typeof token !== 'string') return;
    let active = true;
    sitterAccessAPI
      .view(token)
      .then((view) => {
        if (active) setState({ kind: 'ready', view });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        setState({
          kind: 'error',
          message:
            status === 410
              ? 'This sitter link has expired or was revoked by the owner. Ask them for a new link.'
              : status === 404
                ? 'This sitter link is not valid. Check that you copied the whole link.'
                : 'Could not load the care information. Please try again.',
        });
      });
    return () => {
      active = false;
    };
  }, [router.isReady, token]);

  return (
    <div className="min-h-screen bg-gray-50">
      <Head>
        <title>Pet care instructions — PetChain</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="referrer" content="no-referrer" />
      </Head>
      <main className="mx-auto max-w-xl space-y-4 p-4 pb-12">
        {state.kind === 'loading' && <p className="py-12 text-center text-gray-500">Loading care information…</p>}

        {state.kind === 'error' && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-800">
            {state.message}
          </div>
        )}

        {state.kind === 'ready' && <SitterCareDetails view={state.view} />}
      </main>
    </div>
  );
}

function SitterCareDetails({ view }: { view: SitterCareView }) {
  return (
    <>
      <header className="rounded-2xl bg-blue-600 p-6 text-white">
        <p className="flex items-center gap-2 text-sm opacity-80">
          <PawPrint size={16} aria-hidden="true" /> Sitter access{view.sitterName ? ` for ${view.sitterName}` : ''}
        </p>
        <h1 className="mt-1 text-2xl font-bold">Caring for {view.petName}</h1>
        <p className="mt-2 flex items-center gap-1 text-xs opacity-80">
          <Clock size={14} aria-hidden="true" /> Access ends {new Date(view.expiresAt).toLocaleString()}
        </p>
      </header>

      <section className="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="care-heading">
        <h2 id="care-heading" className="mb-2 font-semibold">Care instructions</h2>
        <p className="whitespace-pre-line text-sm text-gray-700">
          {view.careInstructions || 'The owner has not added care instructions.'}
        </p>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="feeding-heading">
        <h2 id="feeding-heading" className="mb-2 flex items-center gap-2 font-semibold">
          <UtensilsCrossed size={16} aria-hidden="true" /> Feeding schedule
        </h2>
        {view.feedingSchedule.length === 0 ? (
          <p className="text-sm text-gray-500">No feeding schedule provided.</p>
        ) : (
          <ul className="divide-y text-sm">
            {[...view.feedingSchedule]
              .sort((a, b) => a.time.localeCompare(b.time))
              .map((entry, i) => (
                <li key={i} className="flex gap-3 py-2">
                  <span className="w-14 font-mono font-semibold">{entry.time}</span>
                  <span className="flex-1">
                    {entry.food}
                    {entry.amount ? ` — ${entry.amount}` : ''}
                    {entry.notes && <span className="block text-xs text-gray-500">{entry.notes}</span>}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="contacts-heading">
        <h2 id="contacts-heading" className="mb-2 flex items-center gap-2 font-semibold">
          <Users size={16} aria-hidden="true" /> Emergency contacts
        </h2>
        {view.emergencyContacts.length === 0 ? (
          <p className="text-sm text-gray-500">No emergency contacts provided.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {view.emergencyContacts.map((contact, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-gray-50 p-3">
                <span>
                  <span className="font-medium">{contact.name}</span>
                  {contact.relationship && <span className="text-gray-500"> · {contact.relationship}</span>}
                </span>
                <a href={`tel:${contact.phone}`} className="inline-flex items-center gap-1 font-semibold text-blue-700">
                  <Phone size={14} aria-hidden="true" /> {contact.phone}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby="vet-heading">
        <h2 id="vet-heading" className="mb-2 flex items-center gap-2 font-semibold">
          <Stethoscope size={16} aria-hidden="true" /> Vet details
        </h2>
        {view.vetDetails ? (
          <div className="text-sm">
            <p className="font-medium">{view.vetDetails.clinicName}</p>
            {view.vetDetails.address && <p className="text-gray-600">{view.vetDetails.address}</p>}
            <a href={`tel:${view.vetDetails.phone}`} className="mt-1 inline-flex items-center gap-1 font-semibold text-blue-700">
              <Phone size={14} aria-hidden="true" /> {view.vetDetails.phone}
            </a>
            {view.vetDetails.notes && <p className="mt-1 text-gray-600">{view.vetDetails.notes}</p>}
          </div>
        ) : (
          <p className="text-sm text-gray-500">No vet details provided.</p>
        )}
      </section>
    </>
  );
}
