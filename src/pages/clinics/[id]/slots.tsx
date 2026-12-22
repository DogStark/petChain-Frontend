import Head from 'next/head';
import { useRouter } from 'next/router';
import React from 'react';

import ClinicSlotManager from '@/components/Clinics/ClinicSlotManager';

/** Clinic admin: appointment slot management (#1655). */
export default function ClinicSlotsPage() {
  const { query } = useRouter();
  const id = typeof query.id === 'string' ? query.id : null;
  return (
    <>
      <Head>
        <title>Appointment slots — PetChain</title>
      </Head>
      <main className="mx-auto max-w-5xl p-6">
        <h1 className="mb-1 text-2xl font-bold">Appointment slots</h1>
        <p className="mb-6 text-sm text-gray-600">
          Define each vet&apos;s weekly availability, block time off, and set how long each appointment type takes.
          The booking calendar updates as soon as you save.
        </p>
        {id && <ClinicSlotManager clinicId={id} />}
      </main>
    </>
  );
}
