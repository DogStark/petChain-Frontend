"use client";

import { useState } from "react";

export interface VetCertificate {
  licenseType: string;
  issuingAuthority: string;
  expiryDate: string;
  verificationDate?: string;
  verified?: boolean;
}

interface VerificationBadgeProps {
  certificate?: VetCertificate | null;
  className?: string;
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
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function VerificationBadge({
  certificate,
  className = "",
}: VerificationBadgeProps) {
  const [open, setOpen] = useState(false);

  const verified = Boolean(certificate && certificate.verified !== false);

  if (!verified || !certificate) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ${className}`}
        title="This vet has not completed certificate verification yet"
      >
        <span aria-hidden="true">⏳</span>
        Verification Pending
      </span>
    );
  }

  const expired = isExpired(certificate.expiryDate);

  return (
    <span className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
          expired
            ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
            : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
        }`}
      >
        <span aria-hidden="true">{expired ? "⚠️" : "✓"}</span>
        {expired ? "Certificate Expired" : "Verified Vet"}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Vet certificate details"
          className="absolute left-0 top-full z-50 mt-2 w-72 rounded-lg border border-gray-200 bg-white p-3 text-left text-xs text-gray-700 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-gray-900">
              Certificate Details
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close certificate details"
              className="text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          </div>

          {expired && (
            <div className="mb-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-red-700">
              ⚠️ This certificate has expired. Please confirm current licensure.
            </div>
          )}

          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">License type</dt>
              <dd className="font-medium text-gray-900">
                {certificate.licenseType || "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Issuing authority</dt>
              <dd className="font-medium text-gray-900">
                {certificate.issuingAuthority || "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Expiry date</dt>
              <dd
                className={`font-medium ${
                  expired ? "text-red-700" : "text-gray-900"
                }`}
              >
                {formatDate(certificate.expiryDate)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Verification date</dt>
              <dd className="font-medium text-gray-900">
                {formatDate(certificate.verificationDate)}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </span>
  );
}
