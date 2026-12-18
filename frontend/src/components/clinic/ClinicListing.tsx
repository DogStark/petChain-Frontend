import React, { useState } from 'react';

export interface VetCertificate {
  licenseType: string;
  issuingAuthority: string;
  expiryDate: string;
  verificationDate: string;
  verified: boolean;
}

export interface ClinicListingProps {
  clinicName: string;
  vetName: string;
  certificate?: VetCertificate | null;
}

function isExpired(expiryDate: string): boolean {
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry.getTime() < Date.now();
}

export default function ClinicListing({
  clinicName,
  vetName,
  certificate,
}: ClinicListingProps) {
  const [showDetails, setShowDetails] = useState(false);

  const verified = Boolean(certificate?.verified);
  const expired = verified && certificate ? isExpired(certificate.expiryDate) : false;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{clinicName}</h3>
          <p className="text-sm text-gray-600">{vetName}</p>
        </div>

        {verified ? (
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            aria-expanded={showDetails}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
              expired
                ? 'bg-amber-100 text-amber-800'
                : 'bg-green-100 text-green-800'
            }`}
          >
            {expired ? (
              <>
                <span aria-hidden="true">⚠</span>
                Verified · Certificate Expired
              </>
            ) : (
              <>
                <span aria-hidden="true">✓</span>
                Verified Vet
              </>
            )}
          </button>
        ) : (
          <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
            Verification Pending
          </span>
        )}
      </div>

      {verified && showDetails && certificate && (
        <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-gray-100 pt-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-gray-500">License Type</dt>
            <dd className="text-gray-900">{certificate.licenseType}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Issuing Authority</dt>
            <dd className="text-gray-900">{certificate.issuingAuthority}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Expiry Date</dt>
            <dd className={expired ? 'font-medium text-amber-700' : 'text-gray-900'}>
              {certificate.expiryDate}
              {expired && ' (Expired)'}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Verification Date</dt>
            <dd className="text-gray-900">{certificate.verificationDate}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
