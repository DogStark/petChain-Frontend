import Head from 'next/head';
import { useRouter } from 'next/router';
import React from 'react';

import ClinicWebhooksPanel from '@/components/Clinics/ClinicWebhooksPanel';

/** Clinic admin: integration webhooks and delivery log (#1648). */
export default function ClinicWebhooksPage() {
  const router = useRouter();
  const { id } = router.query;

  return (
    <>
      <Head>
        <title>Clinic integrations — PetChain</title>
      </Head>
      <main className="mx-auto max-w-4xl p-6">
        <h1 className="mb-1 text-2xl font-bold">Integrations</h1>
        <p className="mb-6 text-sm text-gray-600">
          Send PetChain events to your practice-management software (e.g. Vetspire, ezyVet). Failed deliveries are
          retried 3 times with exponential backoff.
        </p>
        {typeof id === 'string' && <ClinicWebhooksPanel clinicId={id} />}
      </main>
    </>
  );
}
