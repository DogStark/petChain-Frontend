import Head from 'next/head';
import React from 'react';

import VetTelemedicinePanel from '@/components/Telemedicine/VetTelemedicinePanel';

/** Vet telemedicine settings and consultations (#1646). */
export default function VetTelemedicinePage() {
  return (
    <>
      <Head>
        <title>Telemedicine — PetChain</title>
      </Head>
      <main className="mx-auto max-w-3xl p-6">
        <h1 className="mb-4 text-2xl font-bold">Telemedicine</h1>
        <VetTelemedicinePanel />
      </main>
    </>
  );
}
