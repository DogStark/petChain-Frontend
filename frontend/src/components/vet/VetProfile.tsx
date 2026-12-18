"use client";

import { useState } from "react";

export interface VetCertificate {
  licenseType: string;
  issuingAuthority: string;
  expiryDate: string;
  verificationDate?: string;
  verified?: boolean;
}

export interface VetProfileProps {
  name: string;
  clinicName?: string;
  certificate?: VetCertificate | null;
}

function isExpired(expiryDate: string): boolean {
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry.getTime() < Date.now();
}

function formatDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

export default function VetProfile({ name, clinicName, certificate }: VetProfileProps) {
  const [showDetails, setShowDetails] = useState(false);

  const isVerified = Boolean(certificate && certificate.verified !== false);
  const expired = certificate ? isExpired(certificate.expiryDate) : false;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{name}</h2>
          {clinicName && <p className="text-sm text-gray-500">{clinicName}</p>}
        </div>

        {isVerified ? (
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            aria-expanded={showDetails}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
              expired
                ? "bg-amber-100 text-amber-800"
                : "bg-green-100 text-green-800"
            }`}
          >
            {expired ? (
              <>
                <span aria-hidden="true">⚠</span>
                Certificate Expired
              </>
            ) : (
              <>
                <span aria-hidden="true">✓</span>
                Verified Vet
              </>
            )}
          </button>
        ) : (
          <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
            Verification Pending
          </span>
        )}
      </div>

      {isVerified && showDetails && certificate && (
        <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-gray-100 pt-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-gray-500">License Type</dt>
            <dd className="font-medium text-gray-900">{certificate.licenseType || "—"}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Issuing Authority</dt>
            <dd className="font-medium text-gray-900">{certificate.issuingAuthority || "—"}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Expiry Date</dt>
            <dd className={`font-medium ${expired ? "text-amber-700" : "text-gray-900"}`}>
              {formatDate(certificate.expiryDate)}
              {expired && <span className="ml-1 text-xs">(Expired)</span>}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Verification Date</dt>
            <dd className="font-medium text-gray-900">
              {formatDate(certificate.verificationDate)}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}
