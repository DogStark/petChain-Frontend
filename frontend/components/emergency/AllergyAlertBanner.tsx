import React from 'react';

export interface Allergy {
  id?: string;
  allergen: string;
  reaction?: string;
  severity?: string;
}

interface AllergyAlertBannerProps {
  allergies?: Allergy[];
}

const CRITICAL_SEVERITIES = ['critical', 'severe', 'life-threatening', 'anaphylactic'];

function isCritical(allergy: Allergy): boolean {
  if (!allergy.severity) return false;
  return CRITICAL_SEVERITIES.includes(allergy.severity.toLowerCase());
}

export default function AllergyAlertBanner({ allergies }: AllergyAlertBannerProps) {
  const criticalAllergies = (allergies ?? []).filter(isCritical);

  if (criticalAllergies.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className="w-full rounded-lg border-4 border-red-900 bg-red-600 px-6 py-5 text-white shadow-lg"
    >
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="text-4xl leading-none">
          ⚠️
        </span>
        <div className="flex-1">
          <h2 className="text-2xl font-extrabold uppercase tracking-wide">
            Critical Allergy Alert
          </h2>
          <p className="mt-1 text-lg font-semibold">
            This pet has life-threatening allergies. Avoid exposure immediately.
          </p>
          <ul className="mt-3 space-y-2">
            {criticalAllergies.map((allergy, index) => (
              <li
                key={allergy.id ?? `${allergy.allergen}-${index}`}
                className="text-xl font-bold"
              >
                <span className="uppercase">{allergy.allergen}</span>
                {allergy.reaction ? (
                  <span className="ml-2 font-normal">
                    — Reaction: {allergy.reaction}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
