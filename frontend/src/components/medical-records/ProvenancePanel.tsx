import React, { useState } from 'react';

export interface RecordProvenance {
  verified: boolean;
  vetName?: string;
  clinic?: string;
  licenseNumber?: string;
  transactionHash?: string;
  timestamp?: string;
}

interface ProvenancePanelProps {
  provenance: RecordProvenance;
}

const STELLAR_EXPLORER_TX_URL = 'https://stellar.expert/explorer/public/tx/';

export default function ProvenancePanel({ provenance }: ProvenancePanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!provenance.verified) {
    return (
      <span
        className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700"
        title="This record was self-reported and has not been verified by a licensed veterinarian"
      >
        Self-reported
      </span>
    );
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800 hover:bg-green-200"
      >
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M16.704 5.29a1 1 0 010 1.42l-7.5 7.5a1 1 0 01-1.414 0l-3.5-3.5a1 1 0 111.414-1.42L8.5 12.086l6.79-6.796a1 1 0 011.414 0z"
            clipRule="evenodd"
          />
        </svg>
        Verified by
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Record provenance"
          className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-gray-200 bg-white p-4 text-left shadow-lg"
        >
          <div className="mb-2 text-sm font-semibold text-gray-900">
            Record Provenance
          </div>
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Veterinarian</dt>
              <dd className="font-medium text-gray-900">
                {provenance.vetName ?? 'Unknown'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Clinic</dt>
              <dd className="font-medium text-gray-900">
                {provenance.clinic ?? 'Unknown'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">License number</dt>
              <dd className="font-medium text-gray-900">
                {provenance.licenseNumber ?? 'Unknown'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Timestamp</dt>
              <dd className="font-medium text-gray-900">
                {provenance.timestamp
                  ? new Date(provenance.timestamp).toLocaleString()
                  : 'Unknown'}
              </dd>
            </div>
            <div className="flex flex-col gap-1 pt-1">
              <dt className="text-gray-500">Transaction hash</dt>
              <dd className="break-all font-mono text-gray-900">
                {provenance.transactionHash ? (
                  <a
                    href={`${STELLAR_EXPLORER_TX_URL}${provenance.transactionHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 underline hover:text-blue-800"
                  >
                    {provenance.transactionHash}
                  </a>
                ) : (
                  'Unavailable'
                )}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
